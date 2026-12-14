package com.clinique.pharmacie.sortie;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import com.clinique.pharmacie.audit.AuditService;
import com.clinique.pharmacie.common.BusinessException;
import com.clinique.pharmacie.common.NotFoundException;
import com.clinique.pharmacie.config.ClockConfig;
import com.clinique.pharmacie.sortie.SortieDtos.LigneRetourServiceRequest;
import com.clinique.pharmacie.sortie.SortieDtos.LigneSortieRequest;
import com.clinique.pharmacie.sortie.SortieDtos.LotSortieRequest;
import com.clinique.pharmacie.sortie.SortieDtos.RetourServiceRequest;
import com.clinique.pharmacie.sortie.SortieDtos.SortieRequest;
import com.clinique.pharmacie.sortie.SortieDtos.SortieResponse;
import com.clinique.pharmacie.stock.MouvementCommand;
import com.clinique.pharmacie.stock.MouvementType;
import com.clinique.pharmacie.stock.StockService;
import com.clinique.pharmacie.utilisateur.AppUserDetails;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Sorties d'une pharmacie satellite (cahier des charges §8) : la pharmacie enregistre la demande au nom du
 * médecin, de l'infirmier, de la sage-femme ou du patient, et les lots réellement remis quittent son stock.
 * Les retours du service (§9) n'y rentrent que si le produit est intact.
 */
@Service
public class SortieService {

    static final String DOCUMENT = "SORTIE";

    /** Plafond d'unités de base par ligne, comme pour les autres documents. */
    static final int QUANTITE_MAX = 1_000_000;

    private final JdbcClient jdbc;
    private final StockService stock;
    private final SortieLectures lectures;
    private final AuditService audit;
    private final Clock clock;

    SortieService(JdbcClient jdbc, StockService stock, SortieLectures lectures, AuditService audit, Clock clock) {
        this.jdbc = jdbc;
        this.stock = stock;
        this.lectures = lectures;
        this.audit = audit;
        this.clock = clock;
    }

    private record LotInfo(long id, long produitId, String numero, LocalDate peremption, boolean bloque) {
    }

    private record Demandeur(Long personnelId, String nom) {
    }

    @Transactional
    public SortieResponse creer(SortieRequest req, AppUserDetails u) {
        long pharmacie = exigerPharmacie(u);
        String patient = texte(req.patientNom());
        String motif = texte(req.motif());
        Demandeur demandeur = demandeur(req, patient);
        if (patient == null && motif == null) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "MOTIF_REQUIS",
                    "Sans patient, indiquez l'usage prévu par le service");
        }
        Long serviceId = req.serviceId() != null ? req.serviceId() : servicePharmacie(pharmacie);
        if (serviceId != null && jdbc.sql("select count(*) from service_hospitalier where id = ?").param(serviceId)
                .query(Long.class).single() == 0) {
            throw new NotFoundException("SERVICE_INTROUVABLE", "Service introuvable");
        }

        // 1. Vérifications, sans rien écrire.
        Set<Long> produits = new HashSet<>();
        Set<Long> lotIds = new HashSet<>();
        for (LigneSortieRequest l : req.lignes()) {
            if (!produits.add(l.produitId())) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "LIGNES_EN_DOUBLE",
                        "Un même produit apparaît sur plusieurs lignes");
            }
            l.lots().forEach(x -> lotIds.add(x.lotId()));
        }
        Map<Long, String> nomsProduits = nomsProduits(produits);
        Map<Long, LotInfo> lots = lots(lotIds);
        Map<Long, Integer> enStock = stockPharmacie(lotIds, pharmacie);
        LocalDate aujourdhui = LocalDate.now(clock);
        Map<Long, Long> parLot = new HashMap<>();
        long total = 0;
        for (LigneSortieRequest l : req.lignes()) {
            String produit = nomsProduits.get(l.produitId());
            if (produit == null) {
                throw new NotFoundException("PRODUIT_INTROUVABLE", "Produit introuvable");
            }
            if (l.quantiteDemandee() > QUANTITE_MAX) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "QUANTITE_INVALIDE",
                        "Quantité trop grande pour " + produit);
            }
            Set<Long> lotsLigne = new HashSet<>();
            long remis = 0;
            for (LotSortieRequest x : l.lots()) {
                LotInfo lot = lots.get(x.lotId());
                if (lot == null) {
                    throw new NotFoundException("LOT_INTROUVABLE", "Lot introuvable");
                }
                if (lot.produitId() != l.produitId()) {
                    throw new BusinessException(HttpStatus.BAD_REQUEST, "LOT_AUTRE_PRODUIT",
                            "Le lot " + lot.numero() + " n'est pas un lot de " + produit);
                }
                if (lot.peremption().isBefore(aujourdhui)) {
                    throw new BusinessException(HttpStatus.CONFLICT, "LOT_PERIME",
                            "Le lot " + lot.numero() + " de " + produit + " est périmé : il ne peut pas être remis");
                }
                if (lot.bloque()) {
                    throw new BusinessException(HttpStatus.CONFLICT, "LOT_BLOQUE",
                            "Le lot " + lot.numero() + " de " + produit + " est bloqué : il ne peut pas être remis");
                }
                if (!lotsLigne.add(lot.id())) {
                    throw new BusinessException(HttpStatus.BAD_REQUEST, "LIGNES_EN_DOUBLE",
                            "Le lot " + lot.numero() + " apparaît plusieurs fois");
                }
                remis += x.quantite();
                parLot.merge(lot.id(), (long) x.quantite(), Long::sum);
            }
            if (remis > l.quantiteDemandee()) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "QUANTITE_REMISE_DEPASSE",
                        "La quantité remise de " + produit + " dépasse la quantité demandée");
            }
            total += remis;
        }
        if (total == 0) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "SORTIE_VIDE", "Aucun produit n'est remis");
        }
        parLot.forEach((lotId, quantite) -> {
            if (quantite > enStock.getOrDefault(lotId, 0)) {
                LotInfo lot = lots.get(lotId);
                throw new BusinessException(HttpStatus.CONFLICT, "STOCK_INSUFFISANT",
                        "Stock insuffisant dans votre pharmacie pour " + nomsProduits.get(lot.produitId())
                                + " (lot " + lot.numero() + ")");
            }
        });

        // 2. Écritures.
        Instant maintenant = Instant.now(clock);
        String numero = numeroSuivant(maintenant);
        long id = jdbc.sql("""
                        insert into sortie (numero, emplacement_id, demandeur_type, personnel_id, demandeur_nom,
                                            patient_nom, numero_dossier, service_id, motif, note, cree_par, cree_le)
                        values (:numero, :pharmacie, :type, :personnel, :demandeur, :patient, :dossier, :service,
                                :motif, :note, :creePar, :creeLe) returning id""")
                .param("numero", numero)
                .param("pharmacie", pharmacie)
                .param("type", req.demandeurType().name())
                .param("personnel", demandeur.personnelId())
                .param("demandeur", demandeur.nom())
                .param("patient", patient)
                .param("dossier", texte(req.numeroDossier()))
                .param("service", serviceId)
                .param("motif", motif)
                .param("note", texte(req.note()))
                .param("creePar", u.id())
                .param("creeLe", Timestamp.from(maintenant))
                .query(Long.class).single();
        StringBuilder resume = new StringBuilder("Remis à ").append(demandeur.nom());
        if (patient != null && req.demandeurType() != DemandeurType.PATIENT) {
            resume.append(", patient ").append(patient);
        }
        resume.append(" :");
        for (LigneSortieRequest l : req.lignes()) {
            long ligne = jdbc.sql("""
                            insert into ligne_sortie (sortie_id, produit_id, quantite_demandee)
                            values (?, ?, ?) returning id""")
                    .params(id, l.produitId(), l.quantiteDemandee()).query(Long.class).single();
            int remis = 0;
            for (LotSortieRequest x : l.lots()) {
                jdbc.sql("insert into lot_sortie (ligne_id, lot_id, quantite) values (?, ?, ?)")
                        .params(ligne, x.lotId(), x.quantite()).update();
                stock.enregistrer(new MouvementCommand(MouvementType.SORTIE, x.lotId(), x.quantite(), pharmacie, null,
                        DOCUMENT, id), u.id());
                remis += x.quantite();
            }
            resume.append(' ').append(nomsProduits.get(l.produitId())).append(' ').append(remis).append('/')
                    .append(l.quantiteDemandee()).append(';');
        }
        audit.journaliser(u.id(), "CREATION_SORTIE", DOCUMENT, id, numero, resume.toString());
        return lectures.detail(id, u);
    }

    /** Produits rendus par le service ; seul ce qui est intact rentre dans le stock de la pharmacie. */
    @Transactional
    public SortieResponse retourner(long id, RetourServiceRequest req, AppUserDetails u) {
        long pharmacie = exigerPharmacie(u);
        String numero = jdbc.sql("select numero from sortie where id = ? and emplacement_id = ? for update")
                .params(id, pharmacie).query(String.class).optional()
                .orElseThrow(SortieService::introuvable);
        record LotRemis(long id, long lotId, String produit, String numero, int restant) {
        }
        Map<Long, LotRemis> remis = jdbc.sql("""
                        select ls.id, ls.lot_id, p.nom, l.numero, ls.quantite - ls.quantite_retournee as restant
                        from lot_sortie ls
                        join ligne_sortie li on li.id = ls.ligne_id
                        join lot l on l.id = ls.lot_id
                        join produit p on p.id = l.produit_id
                        where li.sortie_id = ?""")
                .param(id)
                .query((rs, i) -> new LotRemis(rs.getLong("id"), rs.getLong("lot_id"), rs.getString("nom"),
                        rs.getString("numero"), rs.getInt("restant")))
                .list().stream().collect(Collectors.toMap(LotRemis::id, x -> x));
        Map<Long, Integer> demande = new HashMap<>();
        for (LigneRetourServiceRequest l : req.lignes()) {
            LotRemis r = remis.get(l.lotSortieId());
            if (r == null) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "LIGNE_INCONNUE",
                        "Ce lot ne fait pas partie de la sortie " + numero);
            }
            if (demande.merge(r.id(), l.quantite(), Integer::sum) > r.restant()) {
                throw new BusinessException(HttpStatus.CONFLICT, "RETOUR_DEPASSE_REMIS",
                        "On ne peut pas rendre plus de " + r.produit() + " (lot " + r.numero()
                                + ") que ce qui a été remis");
            }
        }
        Instant maintenant = Instant.now(clock);
        StringBuilder resume = new StringBuilder("Rendu par ").append(req.renduPar().strip()).append(" :");
        for (LigneRetourServiceRequest l : req.lignes()) {
            LotRemis r = remis.get(l.lotSortieId());
            jdbc.sql("""
                            insert into retour_service (lot_sortie_id, quantite, etat, motif, rendu_par, recu_par, recu_le)
                            values (?, ?, ?, ?, ?, ?, ?)""")
                    .params(r.id(), l.quantite(), l.etat().name(), l.motif().strip(), req.renduPar().strip(), u.id(),
                            Timestamp.from(maintenant))
                    .update();
            jdbc.sql("update lot_sortie set quantite_retournee = quantite_retournee + ? where id = ?")
                    .params(l.quantite(), r.id()).update();
            if (l.etat() == EtatRetour.INTACT) {
                stock.enregistrer(new MouvementCommand(MouvementType.RETOUR_SERVICE, r.lotId(), l.quantite(), null,
                        pharmacie, DOCUMENT, id), u.id());
            }
            resume.append(' ').append(r.produit()).append(" lot ").append(r.numero()).append(' ')
                    .append(l.quantite()).append(" (").append(l.etat().name().toLowerCase()).append(");");
        }
        audit.journaliser(u.id(), "RETOUR_SERVICE", DOCUMENT, id, numero, resume.toString());
        return lectures.detail(id, u);
    }

    private Demandeur demandeur(SortieRequest req, String patient) {
        if (req.demandeurType() == DemandeurType.PATIENT) {
            if (req.personnelId() != null) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "DEMANDEUR_INCOHERENT",
                        "Un patient demandeur ne se choisit pas dans la liste du personnel");
            }
            if (patient == null) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "PATIENT_REQUIS", "Indiquez le nom du patient");
            }
            return new Demandeur(null, patient);
        }
        if (req.personnelId() == null) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "PERSONNEL_REQUIS",
                    "Choisissez la personne qui demande le produit");
        }
        record Personne(String nom, String prenom, String categorie, boolean actif) {
        }
        Personne p = jdbc.sql("select nom, prenom, categorie, actif from personnel where id = ?")
                .param(req.personnelId())
                .query((rs, i) -> new Personne(rs.getString("nom"), rs.getString("prenom"), rs.getString("categorie"),
                        rs.getBoolean("actif")))
                .optional()
                .orElseThrow(() -> new NotFoundException("PERSONNEL_INTROUVABLE", "Membre du personnel introuvable"));
        if (!p.actif()) {
            throw new BusinessException(HttpStatus.CONFLICT, "PERSONNEL_INACTIF",
                    "Cette personne est désactivée dans la liste du personnel");
        }
        if (!p.categorie().equals(req.demandeurType().name())) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "DEMANDEUR_INCOHERENT",
                    "La personne choisie n'appartient pas à cette catégorie");
        }
        String nom = p.prenom() == null || p.prenom().isBlank() ? p.nom() : p.prenom() + " " + p.nom();
        return new Demandeur(req.personnelId(), nom);
    }

    /** La pharmacie satellite du compte, si elle est active. */
    private long exigerPharmacie(AppUserDetails u) {
        if (!u.estSatellite() || u.emplacementId() == null) {
            throw new BusinessException(HttpStatus.FORBIDDEN, "ACCES_REFUSE", "Accès refusé");
        }
        boolean actif = jdbc.sql("select actif from emplacement where id = ?").param(u.emplacementId())
                .query(Boolean.class).single();
        if (!actif) {
            throw new BusinessException(HttpStatus.CONFLICT, "PHARMACIE_INACTIVE", "Votre pharmacie est désactivée");
        }
        return u.emplacementId();
    }

    private Long servicePharmacie(long pharmacie) {
        return jdbc.sql("""
                        select un.service_id from emplacement e join unite un on un.id = e.unite_id where e.id = ?""")
                .param(pharmacie).query(Long.class).optional().orElse(null);
    }

    private Map<Long, String> nomsProduits(Set<Long> ids) {
        Map<Long, String> r = new HashMap<>();
        if (!ids.isEmpty()) {
            jdbc.sql("select id, nom from produit where id in (:ids)").param("ids", ids)
                    .query(rs -> {
                        r.put(rs.getLong("id"), rs.getString("nom"));
                    });
        }
        return r;
    }

    private Map<Long, LotInfo> lots(Set<Long> ids) {
        if (ids.isEmpty()) {
            return Map.of();
        }
        return jdbc.sql("select id, produit_id, numero, date_peremption, bloque from lot where id in (:ids)")
                .param("ids", ids)
                .query((rs, i) -> new LotInfo(rs.getLong("id"), rs.getLong("produit_id"), rs.getString("numero"),
                        rs.getObject("date_peremption", LocalDate.class), rs.getBoolean("bloque")))
                .list().stream().collect(Collectors.toMap(LotInfo::id, x -> x));
    }

    private Map<Long, Integer> stockPharmacie(Set<Long> ids, long pharmacie) {
        Map<Long, Integer> r = new HashMap<>();
        if (!ids.isEmpty()) {
            jdbc.sql("select lot_id, quantite from stock where emplacement_id = :e and lot_id in (:ids)")
                    .param("e", pharmacie).param("ids", ids)
                    .query(rs -> {
                        r.put(rs.getLong("lot_id"), rs.getInt("quantite"));
                    });
        }
        return r;
    }

    private String numeroSuivant(Instant maintenant) {
        long n = jdbc.sql("select nextval('sortie_numero_seq')").query(Long.class).single();
        return "SOR-%d-%05d".formatted(maintenant.atZone(ClockConfig.ZONE).getYear(), n);
    }

    static NotFoundException introuvable() {
        return new NotFoundException("SORTIE_INTROUVABLE", "Sortie introuvable");
    }

    private static String texte(String s) {
        return s == null || s.isBlank() ? null : s.strip();
    }
}
