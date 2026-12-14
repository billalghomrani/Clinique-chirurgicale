package com.clinique.pharmacie.demande;

import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import com.clinique.pharmacie.audit.AuditService;
import com.clinique.pharmacie.common.BusinessException;
import com.clinique.pharmacie.common.NotFoundException;
import com.clinique.pharmacie.common.PageResponse;
import com.clinique.pharmacie.config.ClockConfig;
import com.clinique.pharmacie.demande.DemandeDtos.AccordRequest;
import com.clinique.pharmacie.demande.DemandeDtos.DemandeRequest;
import com.clinique.pharmacie.demande.DemandeDtos.DemandeResponse;
import com.clinique.pharmacie.demande.DemandeDtos.DemandeResumeResponse;
import com.clinique.pharmacie.demande.DemandeDtos.LigneDemandeRequest;
import com.clinique.pharmacie.demande.DemandeDtos.LigneDemandeResponse;
import com.clinique.pharmacie.demande.DemandeDtos.LigneEnvoiResponse;
import com.clinique.pharmacie.demande.DemandeDtos.RefuserRequest;
import com.clinique.pharmacie.demande.DemandeDtos.ValiderRequest;
import com.clinique.pharmacie.etiquette.EtiquetteService;
import com.clinique.pharmacie.produit.Produit;
import com.clinique.pharmacie.produit.ProduitRepository;
import com.clinique.pharmacie.stock.Lot;
import com.clinique.pharmacie.structure.Emplacement;
import com.clinique.pharmacie.structure.EmplacementRepository;
import com.clinique.pharmacie.utilisateur.AppUser;
import com.clinique.pharmacie.utilisateur.AppUserDetails;
import com.clinique.pharmacie.utilisateur.AppUserRepository;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Demandes des pharmacies satellites, côté pharmacie satellite (brouillon, envoi, annulation) et lecture.
 * Une pharmacie satellite ne voit que ses demandes ; la centrale voit toutes celles qui lui ont été envoyées.
 */
@Service
public class DemandeService {

    /** Plafond d'unités de base par ligne, comme pour les bons et les réceptions. */
    static final int QUANTITE_MAX = 1_000_000;

    private final DemandeRepository demandes;
    private final LigneEnvoiRepository envoisRepository;
    private final ProduitRepository produits;
    private final EmplacementRepository emplacements;
    private final AppUserRepository utilisateurs;
    private final JdbcClient jdbc;
    private final Clock clock;
    private final AuditService audit;

    DemandeService(DemandeRepository demandes, LigneEnvoiRepository envoisRepository, ProduitRepository produits,
            EmplacementRepository emplacements, AppUserRepository utilisateurs, JdbcClient jdbc, Clock clock, AuditService audit) {
        this.demandes = demandes;
        this.envoisRepository = envoisRepository;
        this.produits = produits;
        this.emplacements = emplacements;
        this.utilisateurs = utilisateurs;
        this.jdbc = jdbc;
        this.clock = clock;
        this.audit = audit;
    }

    @Transactional
    public DemandeResponse creer(DemandeRequest req, AppUserDetails u) {
        Emplacement pharmacie = emplacements.findById(u.emplacementId())
                .orElseThrow(() -> new NotFoundException("EMPLACEMENT_INTROUVABLE", "Pharmacie introuvable"));
        exigerPharmacieActive(pharmacie);
        Demande d = new Demande(numeroSuivant(), pharmacie, utilisateurs.getReferenceById(u.id()), Instant.now(clock));
        appliquer(d, req);
        demandes.save(d);
        demandes.flush();
        audit.journaliser(u.id(), "CREATION_DEMANDE", DOCUMENT, d.getId(), d.getNumero(), quantitesDemandees(d));
        return detail(d.getId(), u);
    }

    @Transactional
    public DemandeResponse modifier(long id, DemandeRequest req, AppUserDetails u) {
        Demande d = verrouillerVisible(id, u);
        exigerBrouillon(d);
        String avant = quantitesDemandees(d);
        d.viderLignes();
        // Supprime d'abord les anciennes lignes : la même paire (demande, produit) peut revenir.
        demandes.flush();
        appliquer(d, req);
        demandes.flush();
        String apres = quantitesDemandees(d);
        if (!apres.equals(avant)) {
            audit.journaliser(u.id(), "MODIFICATION_DEMANDE", DOCUMENT, id, d.getNumero(),
                    "Avant : " + avant + "\nAprès : " + apres);
        }
        return detail(id, u);
    }

    @Transactional
    public DemandeResponse envoyer(long id, AppUserDetails u) {
        Demande d = verrouillerVisible(id, u);
        exigerBrouillon(d);
        if (d.getLignes().isEmpty()) {
            throw new BusinessException(HttpStatus.CONFLICT, "DEMANDE_SANS_LIGNE", "La demande ne contient aucun produit");
        }
        for (LigneDemande l : d.getLignes()) {
            if (!l.getProduit().isActif()) {
                throw produitInactif(l.getProduit());
            }
        }
        exigerPharmacieActive(d.getEmplacement());
        d.envoyer(Instant.now(clock));
        demandes.flush();
        audit.journaliser(u.id(), "ENVOI_DEMANDE", DOCUMENT, id, d.getNumero(), quantitesDemandees(d));
        return detail(id, u);
    }

    @Transactional
    public DemandeResponse annuler(long id, AppUserDetails u) {
        Demande d = verrouillerVisible(id, u);
        if (d.getStatut() != StatutDemande.BROUILLON && d.getStatut() != StatutDemande.ENVOYEE) {
            throw new BusinessException(HttpStatus.CONFLICT, "DEMANDE_NON_ANNULABLE",
                    "Seule une demande en brouillon ou envoyée, pas encore validée, peut être annulée");
        }
        StatutDemande statut = d.getStatut();
        d.annuler();
        demandes.flush();
        audit.journaliser(u.id(), "ANNULATION_DEMANDE", DOCUMENT, id, d.getNumero(),
                "Statut avant annulation : " + statut);
        return detail(id, u);
    }

    /**
     * Validation par le pharmacien (conception §7.3) : une quantité accordée par ligne, au plus la quantité
     * demandée ; moins que demandé exige un motif. Le reste non accordé est simplement annulé.
     */
    @Transactional
    public DemandeResponse valider(long id, ValiderRequest req, AppUserDetails u) {
        Demande d = verrouillerVisible(id, u);
        exigerStatut(d, StatutDemande.ENVOYEE);
        Map<Long, AccordRequest> parLigne = new HashMap<>();
        for (AccordRequest a : req.lignes()) {
            if (parLigne.put(a.ligneId(), a) != null) {
                throw lignesIncompletes();
            }
        }
        Set<Long> lignes = d.getLignes().stream().map(LigneDemande::getId).collect(Collectors.toSet());
        if (!parLigne.keySet().equals(lignes)) {
            throw lignesIncompletes();
        }
        boolean accorde = false;
        for (LigneDemande l : d.getLignes()) {
            AccordRequest a = parLigne.get(l.getId());
            int quantite = a.quantiteAccordee();
            if (quantite > l.getQuantiteDemandee()) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "QUANTITE_ACCORDEE_INVALIDE",
                        "La quantité accordée pour " + l.getProduit().getNom() + " dépasse la quantité demandée");
            }
            if (quantite == l.getQuantiteDemandee()) {
                l.accorder(quantite, null, null);
            } else {
                String texte = a.motifTexte() == null || a.motifTexte().isBlank() ? null : a.motifTexte().strip();
                if (a.motif() == null || (a.motif() == MotifAccord.AUTRE && texte == null)) {
                    throw new BusinessException(HttpStatus.BAD_REQUEST, "MOTIF_REQUIS",
                            "Indiquez pourquoi moins que demandé est accordé pour " + l.getProduit().getNom());
                }
                l.accorder(quantite, a.motif(), texte);
            }
            accorde |= quantite > 0;
        }
        if (!accorde) {
            throw new BusinessException(HttpStatus.CONFLICT, "RIEN_ACCORDE",
                    "Aucune quantité n'est accordée : refusez la demande à la place");
        }
        d.valider(utilisateurs.getReferenceById(u.id()), Instant.now(clock));
        demandes.flush();
        audit.journaliser(u.id(), "VALIDATION_DEMANDE", DOCUMENT, id, d.getNumero(), quantitesAccordees(d));
        return detail(id, u);
    }

    /**
     * Refus motivé, visible par la pharmacie satellite. Possible aussi après validation : une demande validée
     * qu'on ne peut pas du tout préparer ne doit pas rester ouverte.
     */
    @Transactional
    public DemandeResponse refuser(long id, RefuserRequest req, AppUserDetails u) {
        Demande d = verrouillerVisible(id, u);
        exigerStatut(d, StatutDemande.ENVOYEE, StatutDemande.VALIDEE);
        d.refuser(req.motif().strip());
        demandes.flush();
        audit.journaliser(u.id(), "REFUS_DEMANDE", DOCUMENT, id, d.getNumero(), req.motif().strip());
        return detail(id, u);
    }

    @Transactional(readOnly = true)
    public DemandeResponse detail(long id, AppUserDetails u) {
        Demande d = demandes.findDetailById(id).filter(x -> visible(x, u)).orElseThrow(DemandeService::introuvable);
        Map<Long, Long> central = stockCentralParProduit(d.getLignes().stream().map(l -> l.getProduit().getId()).toList());
        Map<Long, Integer> envoye = new HashMap<>();
        List<LigneEnvoiResponse> envois = new ArrayList<>();
        for (LigneEnvoi e : envoisRepository.findDetailByDemandeId(id)) {
            envoye.merge(e.getLigneDemande().getId(), e.getQuantiteEnvoyee(), Integer::sum);
            Produit p = e.getLigneDemande().getProduit();
            Lot lot = e.getLot();
            envois.add(new LigneEnvoiResponse(e.getId(), e.getLigneDemande().getId(), p.getId(), p.getNom(),
                    p.getUniteBase(), p.getUnitesParBoite(), lot.getId(), lot.getNumero(), lot.getDatePeremption(),
                    EtiquetteService.codeInterne(lot.getId()), e.getQuantiteEnvoyee(), e.getQuantiteRecue(),
                    e.getMotif(), e.getMotifTexte(), e.getTraitement(), e.getTraitementMotif(), nom(e.getTraitePar()),
                    heure(e.getTraiteLe())));
        }
        List<LigneDemandeResponse> lignes = d.getLignes().stream().map(l -> {
            Produit p = l.getProduit();
            return new LigneDemandeResponse(l.getId(), p.getId(), p.getCode(), p.getNom(), p.getFormeDosage(),
                    p.getUniteBase(), p.getUnitesParBoite(), l.getQuantiteDemandee(), l.getQuantiteAccordee(),
                    l.getMotif(), l.getMotifTexte(), envoye.getOrDefault(l.getId(), 0),
                    central.getOrDefault(p.getId(), 0L));
        }).toList();
        return new DemandeResponse(d.getId(), d.getNumero(), d.getEmplacement().getId(), d.getEmplacement().getNom(),
                d.getStatut(), d.isUrgent(), d.getNote(), d.getMotifRefus(), nom(d.getCreePar()), heure(d.getCreeLe()),
                heure(d.getEnvoyeeLe()), nom(d.getValideePar()), heure(d.getValideeLe()), nom(d.getExpedieePar()),
                heure(d.getExpedieeLe()), nom(d.getRecuePar()), heure(d.getRecueLe()), heure(d.getClotureeLe()),
                lignes, envois);
    }

    /** La demande à imprimer en bon de transfert : seulement une fois les lots partis de la pharmacie centrale. */
    @Transactional(readOnly = true)
    public DemandeResponse pourBonTransfert(long id, AppUserDetails u) {
        DemandeResponse d = detail(id, u);
        if (!Set.of(StatutDemande.EXPEDIEE, StatutDemande.RECUE, StatutDemande.RECUE_ECART, StatutDemande.CLOTUREE)
                .contains(d.statut())) {
            throw new BusinessException(HttpStatus.CONFLICT, "BON_TRANSFERT_INDISPONIBLE",
                    "Le bon de transfert existe une fois l'envoi confirmé");
        }
        return d;
    }

    /**
     * Liste des demandes. Pharmacie satellite : les siennes, les plus récentes d'abord. Centrale « à traiter » :
     * envoyées ou validées, urgentes d'abord puis par ancienneté d'envoi. Centrale sinon : toutes celles envoyées.
     */
    @Transactional(readOnly = true)
    public PageResponse<DemandeResumeResponse> lister(boolean aTraiter, List<StatutDemande> statuts, Long emplacementId,
            int page, int size, AppUserDetails u) {
        List<String> conditions = new ArrayList<>();
        Map<String, Object> params = new HashMap<>();
        boolean filtrerStatuts = statuts != null && !statuts.isEmpty();
        String ordre;
        if (u.estSatellite()) {
            conditions.add("d.emplacement_id = :pharmacie");
            params.put("pharmacie", u.emplacementId());
            ordre = "d.cree_le desc, d.id desc";
        } else if (aTraiter) {
            conditions.add("d.statut in ('ENVOYEE', 'VALIDEE')");
            filtrerStatuts = false;
            ordre = "d.urgent desc, d.envoyee_le asc, d.id asc";
        } else {
            conditions.add("d.envoyee_le is not null");
            if (emplacementId != null) {
                conditions.add("d.emplacement_id = :pharmacie");
                params.put("pharmacie", emplacementId);
            }
            ordre = "d.envoyee_le desc, d.id desc";
        }
        if (filtrerStatuts) {
            conditions.add("d.statut in (:statuts)");
            params.put("statuts", statuts.stream().map(Enum::name).toList());
        }
        String where = " where " + String.join(" and ", conditions);
        long total = jdbc.sql("select count(*) from demande d" + where).params(params).query(Long.class).single();
        Pageable pageable = PageResponse.pageable(page, size, Sort.unsorted());
        List<DemandeResumeResponse> contenu = jdbc.sql("""
                        select d.id, d.numero, e.nom as pharmacie, d.statut, d.urgent, d.cree_le, d.envoyee_le,
                               d.expediee_le,
                               (select count(*) from ligne_demande l where l.demande_id = d.id) as nombre
                        from demande d join emplacement e on e.id = d.emplacement_id"""
                        + where + " order by " + ordre + " limit :limite offset :decalage")
                .params(params)
                .param("limite", pageable.getPageSize())
                .param("decalage", pageable.getOffset())
                .query((rs, i) -> new DemandeResumeResponse(rs.getLong("id"), rs.getString("numero"),
                        rs.getString("pharmacie"), StatutDemande.valueOf(rs.getString("statut")),
                        rs.getBoolean("urgent"), heure(rs.getObject("cree_le", OffsetDateTime.class)),
                        heure(rs.getObject("envoyee_le", OffsetDateTime.class)),
                        heure(rs.getObject("expediee_le", OffsetDateTime.class)), rs.getInt("nombre")))
                .list();
        return new PageResponse<>(contenu, total, pageable.getPageNumber(), pageable.getPageSize());
    }

    /** La demande, si ce compte peut la voir ; sinon 404, pour ne pas révéler qu'elle existe. */
    /** Type d'objet des lignes du journal d'audit écrites pour une demande. */
    static final String DOCUMENT = "DEMANDE";

    /** « Produit × quantité » de chaque ligne, pour le journal d'audit. */
    static String quantitesDemandees(Demande d) {
        if (d.getLignes().isEmpty()) {
            return "Aucun produit";
        }
        return d.getLignes().stream()
                .map(l -> l.getProduit().getNom() + " × " + l.getQuantiteDemandee())
                .collect(Collectors.joining(" ; "));
    }

    /** Pour chaque ligne : demandé, accordé et le motif d'une réduction, pour le journal d'audit. */
    static String quantitesAccordees(Demande d) {
        return d.getLignes().stream().map(l -> {
            String texte = l.getProduit().getNom() + " : demandé " + l.getQuantiteDemandee() + ", accordé "
                    + l.getQuantiteAccordee();
            if (l.getMotif() != null) {
                texte += " (" + l.getMotif() + (l.getMotifTexte() == null ? "" : " – " + l.getMotifTexte()) + ")";
            }
            return texte;
        }).collect(Collectors.joining(" ; "));
    }

    Demande trouverVisible(long id, AppUserDetails u) {
        return demandes.findById(id).filter(d -> visible(d, u)).orElseThrow(DemandeService::introuvable);
    }

    /**
     * Comme {@link #trouverVisible}, mais verrouillée jusqu'à la fin de la transaction : à utiliser pour tout
     * changement de statut, avant de lire ce statut.
     */
    Demande verrouillerVisible(long id, AppUserDetails u) {
        return demandes.findVerrouilleById(id).filter(d -> visible(d, u)).orElseThrow(DemandeService::introuvable);
    }

    /**
     * Une pharmacie satellite voit ses propres demandes ; la centrale voit celles qui lui ont été envoyées
     * (jamais un brouillon, ni un brouillon annulé avant d'être envoyé).
     */
    private static boolean visible(Demande d, AppUserDetails u) {
        if (u.estSatellite()) {
            return d.getEmplacement().getId().equals(u.emplacementId());
        }
        return d.getEnvoyeeLe() != null;
    }

    static NotFoundException introuvable() {
        return new NotFoundException("DEMANDE_INTROUVABLE", "Demande introuvable");
    }

    static OffsetDateTime heure(Instant instant) {
        return instant == null ? null : instant.atZone(ClockConfig.ZONE).toOffsetDateTime();
    }

    static OffsetDateTime heure(OffsetDateTime date) {
        return date == null ? null : date.atZoneSameInstant(ClockConfig.ZONE).toOffsetDateTime();
    }

    static String nom(AppUser u) {
        return u == null ? null : u.getNomComplet();
    }

    /** Quantité de chaque produit à la pharmacie centrale (comme la colonne « Centrale » du stock). */
    Map<Long, Long> stockCentralParProduit(List<Long> produitIds) {
        Map<Long, Long> resultat = new HashMap<>();
        if (produitIds.isEmpty()) {
            return resultat;
        }
        jdbc.sql("""
                        select l.produit_id, sum(st.quantite) as q
                        from stock st
                        join lot l on l.id = st.lot_id
                        join emplacement e on e.id = st.emplacement_id
                        where e.type = 'CENTRAL' and l.produit_id in (:produits)
                        group by l.produit_id""")
                .param("produits", produitIds)
                .query(rs -> {
                    resultat.put(rs.getLong("produit_id"), rs.getLong("q"));
                });
        return resultat;
    }

    private String numeroSuivant() {
        long n = jdbc.sql("select nextval('demande_numero_seq')").query(Long.class).single();
        int annee = Instant.now(clock).atZone(ClockConfig.ZONE).getYear();
        return "DEM-%d-%05d".formatted(annee, n);
    }

    /** En-tête et lignes ; un même produit sur plusieurs lignes est regroupé en une seule. */
    private void appliquer(Demande d, DemandeRequest req) {
        String note = req.note() == null || req.note().isBlank() ? null : req.note().strip();
        d.modifierEntete(req.urgent(), note);
        Map<Long, Long> quantites = new LinkedHashMap<>();
        for (LigneDemandeRequest l : req.lignes()) {
            quantites.merge(l.produitId(), (long) l.quantite(), Long::sum);
        }
        Map<Long, Produit> parId = produits.findAllById(quantites.keySet()).stream()
                .collect(Collectors.toMap(Produit::getId, Function.identity()));
        quantites.forEach((produitId, quantite) -> {
            Produit p = parId.get(produitId);
            if (p == null) {
                throw new NotFoundException("PRODUIT_INTROUVABLE", "Produit introuvable");
            }
            if (!p.isActif()) {
                throw produitInactif(p);
            }
            if (quantite > QUANTITE_MAX) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "QUANTITE_INVALIDE",
                        "Quantité trop grande pour " + p.getNom());
            }
            d.ajouter(new LigneDemande(d, p, quantite.intValue()));
        });
    }

    /** Refuse l'opération si la demande n'est dans aucun des statuts attendus (409 DEMANDE_STATUT_INVALIDE). */
    static void exigerStatut(Demande d, StatutDemande... attendus) {
        for (StatutDemande s : attendus) {
            if (d.getStatut() == s) {
                return;
            }
        }
        throw new BusinessException(HttpStatus.CONFLICT, "DEMANDE_STATUT_INVALIDE",
                "La demande " + d.getNumero() + " a changé entre-temps : rechargez-la");
    }

    private static BusinessException lignesIncompletes() {
        return new BusinessException(HttpStatus.BAD_REQUEST, "LIGNES_INCOMPLETES",
                "Chaque ligne de la demande doit recevoir une quantité, une seule fois");
    }

    private static void exigerBrouillon(Demande d) {
        if (d.getStatut() != StatutDemande.BROUILLON) {
            throw new BusinessException(HttpStatus.CONFLICT, "DEMANDE_NON_MODIFIABLE",
                    "La demande " + d.getNumero() + " a déjà été envoyée : elle ne peut plus être modifiée");
        }
    }

    private static void exigerPharmacieActive(Emplacement pharmacie) {
        if (!pharmacie.isActif()) {
            throw new BusinessException(HttpStatus.CONFLICT, "PHARMACIE_INACTIVE",
                    "La pharmacie " + pharmacie.getNom() + " est désactivée");
        }
    }

    private static BusinessException produitInactif(Produit p) {
        return new BusinessException(HttpStatus.CONFLICT, "PRODUIT_INACTIF", "Le produit " + p.getNom() + " est désactivé");
    }
}
