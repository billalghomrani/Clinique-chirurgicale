package com.clinique.pharmacie.retour;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import com.clinique.pharmacie.audit.AuditService;
import com.clinique.pharmacie.common.BusinessException;
import com.clinique.pharmacie.common.NotFoundException;
import com.clinique.pharmacie.config.ClockConfig;
import com.clinique.pharmacie.quarantaine.QuarantaineService;
import com.clinique.pharmacie.quarantaine.TypeOperation;
import com.clinique.pharmacie.retour.RetourDtos.DecisionLigneRequest;
import com.clinique.pharmacie.retour.RetourDtos.LigneRetourRequest;
import com.clinique.pharmacie.retour.RetourDtos.RetourRequest;
import com.clinique.pharmacie.retour.RetourDtos.RetourResponse;
import com.clinique.pharmacie.retour.RetourDtos.TraitementRequest;
import com.clinique.pharmacie.sortie.EtatRetour;
import com.clinique.pharmacie.stock.MouvementCommand;
import com.clinique.pharmacie.stock.MouvementType;
import com.clinique.pharmacie.stock.StockService;
import com.clinique.pharmacie.structure.EmplacementRepository;
import com.clinique.pharmacie.utilisateur.AppUserDetails;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Retours d'une pharmacie satellite vers la pharmacie centrale (cahier des charges §9). La pharmacie envoie les
 * produits (ils passent « en transit »), la centrale décide ligne par ligne : accepté dans le stock disponible,
 * isolé en quarantaine, détruit ou rendu à la pharmacie. Un produit ouvert, endommagé, périmé ou bloqué ne
 * revient jamais directement dans le stock disponible.
 */
@Service
public class RetourService {

    static final String DOCUMENT = "RETOUR";

    static final int QUANTITE_MAX = 1_000_000;

    private final JdbcClient jdbc;
    private final StockService stock;
    private final RetourLectures lectures;
    private final QuarantaineService quarantaine;
    private final EmplacementRepository emplacements;
    private final AuditService audit;
    private final Clock clock;

    RetourService(JdbcClient jdbc, StockService stock, RetourLectures lectures, QuarantaineService quarantaine,
            EmplacementRepository emplacements, AuditService audit, Clock clock) {
        this.jdbc = jdbc;
        this.stock = stock;
        this.lectures = lectures;
        this.quarantaine = quarantaine;
        this.emplacements = emplacements;
        this.audit = audit;
        this.clock = clock;
    }

    private record LotInfo(long id, String numero, String produit, LocalDate peremption, boolean bloque) {
    }

    @Transactional
    public RetourResponse creer(RetourRequest req, AppUserDetails u) {
        long pharmacie = exigerPharmacie(u);
        Set<Long> ids = new HashSet<>();
        for (LigneRetourRequest l : req.lignes()) {
            if (!ids.add(l.lotId())) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "LIGNES_EN_DOUBLE",
                        "Un même lot apparaît sur plusieurs lignes");
            }
            if (l.quantite() > QUANTITE_MAX) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "QUANTITE_INVALIDE", "Quantité trop grande");
            }
        }
        Map<Long, LotInfo> lots = lots(ids);
        Map<Long, Integer> enStock = new HashMap<>();
        jdbc.sql("select lot_id, quantite from stock where emplacement_id = :e and lot_id in (:ids)")
                .param("e", pharmacie).param("ids", ids)
                .query(rs -> {
                    enStock.put(rs.getLong("lot_id"), rs.getInt("quantite"));
                });
        for (LigneRetourRequest l : req.lignes()) {
            LotInfo lot = lots.get(l.lotId());
            if (lot == null) {
                throw new NotFoundException("LOT_INTROUVABLE", "Lot introuvable");
            }
            if (l.quantite() > enStock.getOrDefault(lot.id(), 0)) {
                throw new BusinessException(HttpStatus.CONFLICT, "STOCK_INSUFFISANT",
                        "Stock insuffisant dans votre pharmacie pour " + lot.produit() + " (lot " + lot.numero() + ")");
            }
        }

        Instant maintenant = Instant.now(clock);
        long n = jdbc.sql("select nextval('retour_numero_seq')").query(Long.class).single();
        String numero = "RET-%d-%05d".formatted(maintenant.atZone(ClockConfig.ZONE).getYear(), n);
        long id = jdbc.sql("""
                        insert into retour (numero, emplacement_id, statut, note, cree_par, cree_le)
                        values (?, ?, 'ENVOYE', ?, ?, ?) returning id""")
                .params(numero, pharmacie, texte(req.note()), u.id(), Timestamp.from(maintenant))
                .query(Long.class).single();
        long transit = emplacements.transit().getId();
        StringBuilder resume = new StringBuilder("Envoyé à la pharmacie centrale :");
        for (LigneRetourRequest l : req.lignes()) {
            jdbc.sql("insert into ligne_retour (retour_id, lot_id, quantite, etat, motif) values (?, ?, ?, ?, ?)")
                    .params(id, l.lotId(), l.quantite(), l.etat().name(), l.motif().strip()).update();
            stock.enregistrer(new MouvementCommand(MouvementType.RETOUR_PHARMACIE, l.lotId(), l.quantite(), pharmacie,
                    transit, DOCUMENT, id), u.id());
            LotInfo lot = lots.get(l.lotId());
            resume.append(' ').append(lot.produit()).append(" lot ").append(lot.numero()).append(' ')
                    .append(l.quantite()).append(" (").append(l.etat().name().toLowerCase()).append(");");
        }
        audit.journaliser(u.id(), "CREATION_RETOUR", DOCUMENT, id, numero, resume.toString());
        return lectures.detail(id, u);
    }

    @Transactional
    public RetourResponse traiter(long id, TraitementRequest req, AppUserDetails u) {
        record Entete(String numero, long pharmacie, String statut) {
        }
        Entete r = jdbc.sql("select numero, emplacement_id, statut from retour where id = ? for update").param(id)
                .query((rs, i) -> new Entete(rs.getString("numero"), rs.getLong("emplacement_id"),
                        rs.getString("statut")))
                .optional().orElseThrow(RetourService::introuvable);
        if (!StatutRetour.ENVOYE.name().equals(r.statut())) {
            throw new BusinessException(HttpStatus.CONFLICT, "RETOUR_DEJA_TRAITE", "Ce retour a déjà été traité");
        }
        record Ligne(long id, long lotId, int quantite, EtatRetour etat, String motif) {
        }
        Map<Long, Ligne> lignes = jdbc.sql("select id, lot_id, quantite, etat, motif from ligne_retour where retour_id = ?")
                .param(id)
                .query((rs, i) -> new Ligne(rs.getLong("id"), rs.getLong("lot_id"), rs.getInt("quantite"),
                        EtatRetour.valueOf(rs.getString("etat")), rs.getString("motif")))
                .list().stream().collect(Collectors.toMap(Ligne::id, x -> x));
        Map<Long, LotInfo> lots = lots(lignes.values().stream().map(Ligne::lotId).collect(Collectors.toSet()));
        LocalDate aujourdhui = LocalDate.now(clock);
        Map<Long, DecisionLigneRequest> decisions = new HashMap<>();
        for (DecisionLigneRequest d : req.lignes()) {
            Ligne l = lignes.get(d.ligneId());
            if (l == null) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "LIGNE_INCONNUE",
                        "Cette ligne ne fait pas partie du retour " + r.numero());
            }
            if (decisions.put(l.id(), d) != null) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "LIGNES_EN_DOUBLE",
                        "Une même ligne reçoit plusieurs décisions");
            }
            LotInfo lot = lots.get(l.lotId());
            if (d.decision() == DecisionRetour.ACCEPTE) {
                if (l.etat() != EtatRetour.INTACT) {
                    throw new BusinessException(HttpStatus.CONFLICT, "RETOUR_NON_ACCEPTABLE",
                            lot.produit() + " (lot " + lot.numero() + ") n'est pas intact : il ne peut pas rejoindre"
                                    + " le stock disponible");
                }
                if (lot.peremption().isBefore(aujourdhui)) {
                    throw new BusinessException(HttpStatus.CONFLICT, "LOT_PERIME",
                            "Le lot " + lot.numero() + " de " + lot.produit() + " est périmé");
                }
                if (lot.bloque()) {
                    throw new BusinessException(HttpStatus.CONFLICT, "LOT_BLOQUE",
                            "Le lot " + lot.numero() + " de " + lot.produit() + " est bloqué");
                }
            }
            if ((d.decision() == DecisionRetour.REFUSE || d.decision() == DecisionRetour.DETRUIT)
                    && texte(d.motif()) == null) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "MOTIF_REQUIS",
                        "Indiquez pourquoi " + lot.produit() + " (lot " + lot.numero() + ") est "
                                + (d.decision() == DecisionRetour.REFUSE ? "refusé" : "détruit"));
            }
        }
        if (decisions.size() != lignes.size()) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "DECISION_MANQUANTE",
                    "Chaque ligne du retour doit recevoir une décision");
        }

        long transit = emplacements.transit().getId();
        long central = emplacements.central().getId();
        long isolement = emplacements.quarantaine().getId();
        StringBuilder resume = new StringBuilder();
        for (Ligne l : lignes.values().stream().sorted((a, b) -> Long.compare(a.id(), b.id())).toList()) {
            DecisionLigneRequest d = decisions.get(l.id());
            String motif = texte(d.motif());
            jdbc.sql("update ligne_retour set decision = ?, decision_motif = ? where id = ?")
                    .params(d.decision().name(), motif, l.id()).update();
            switch (d.decision()) {
                case ACCEPTE -> stock.enregistrer(new MouvementCommand(MouvementType.RETOUR_ACCEPTE, l.lotId(),
                        l.quantite(), transit, central, DOCUMENT, id), u.id());
                case REFUSE -> stock.enregistrer(new MouvementCommand(MouvementType.RETOUR_REFUSE, l.lotId(),
                        l.quantite(), transit, r.pharmacie(), DOCUMENT, id), u.id());
                case QUARANTAINE -> {
                    stock.enregistrer(new MouvementCommand(MouvementType.ISOLEMENT, l.lotId(), l.quantite(), transit,
                            isolement, DOCUMENT, id), u.id());
                    quarantaine.journaliser(TypeOperation.ISOLEMENT, l.lotId(), l.quantite(),
                            motif != null ? motif : "Retour " + r.numero() + " : " + l.motif(), id, u.id());
                }
                case DETRUIT -> {
                    stock.enregistrer(new MouvementCommand(MouvementType.DESTRUCTION, l.lotId(), l.quantite(),
                            transit, null, DOCUMENT, id), u.id());
                    quarantaine.journaliser(TypeOperation.DESTRUCTION, l.lotId(), l.quantite(), motif, id, u.id());
                }
            }
            LotInfo lot = lots.get(l.lotId());
            resume.append(lot.produit()).append(" lot ").append(lot.numero()).append(' ').append(l.quantite())
                    .append(" : ").append(d.decision().name().toLowerCase());
            if (motif != null) {
                resume.append(" (").append(motif).append(')');
            }
            resume.append("; ");
        }
        jdbc.sql("update retour set statut = 'TRAITE', traite_par = ?, traite_le = ? where id = ?")
                .params(u.id(), Timestamp.from(Instant.now(clock)), id).update();
        audit.journaliser(u.id(), "TRAITEMENT_RETOUR", DOCUMENT, id, r.numero(), resume.toString());
        return lectures.detail(id, u);
    }

    private Map<Long, LotInfo> lots(Set<Long> ids) {
        if (ids.isEmpty()) {
            return Map.of();
        }
        return jdbc.sql("""
                        select l.id, l.numero, p.nom, l.date_peremption, l.bloque
                        from lot l join produit p on p.id = l.produit_id where l.id in (:ids)""")
                .param("ids", ids)
                .query((rs, i) -> new LotInfo(rs.getLong("id"), rs.getString("numero"), rs.getString("nom"),
                        rs.getObject("date_peremption", LocalDate.class), rs.getBoolean("bloque")))
                .list().stream().collect(Collectors.toMap(LotInfo::id, x -> x));
    }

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

    static NotFoundException introuvable() {
        return new NotFoundException("RETOUR_INTROUVABLE", "Retour introuvable");
    }

    private static String texte(String s) {
        return s == null || s.isBlank() ? null : s.strip();
    }
}
