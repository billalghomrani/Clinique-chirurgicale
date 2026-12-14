package com.clinique.pharmacie.inventaire;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

import com.clinique.pharmacie.audit.AuditService;
import com.clinique.pharmacie.common.BusinessException;
import com.clinique.pharmacie.common.NotFoundException;
import com.clinique.pharmacie.config.ClockConfig;
import com.clinique.pharmacie.inventaire.InventaireDtos.AjoutRequest;
import com.clinique.pharmacie.inventaire.InventaireDtos.ComptageRequest;
import com.clinique.pharmacie.inventaire.InventaireDtos.CreationRequest;
import com.clinique.pharmacie.inventaire.InventaireDtos.InventaireResponse;
import com.clinique.pharmacie.inventaire.InventaireDtos.LigneInventaireResponse;
import com.clinique.pharmacie.stock.MouvementCommand;
import com.clinique.pharmacie.stock.MouvementType;
import com.clinique.pharmacie.stock.StockService;
import com.clinique.pharmacie.structure.EmplacementRepository;
import com.clinique.pharmacie.utilisateur.AppUserDetails;
import com.clinique.pharmacie.utilisateur.Role;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Inventaires (cahier des charges §10). Chaque pharmacie compte son propre stock ; la pharmacie centrale compte
 * le sien. Le stock n'est jamais modifié pendant le comptage : à la validation par un pharmacien ou un
 * administrateur, chaque écart (compté − attendu) devient un mouvement AJUSTEMENT_INVENTAIRE, avec le stock avant
 * et après la régularisation et la raison de l'écart.
 */
@Service
public class InventaireService {

    static final String DOCUMENT = "INVENTAIRE";

    private final JdbcClient jdbc;
    private final StockService stock;
    private final InventaireLectures lectures;
    private final EmplacementRepository emplacements;
    private final AuditService audit;
    private final Clock clock;

    InventaireService(JdbcClient jdbc, StockService stock, InventaireLectures lectures,
            EmplacementRepository emplacements, AuditService audit, Clock clock) {
        this.jdbc = jdbc;
        this.stock = stock;
        this.lectures = lectures;
        this.emplacements = emplacements;
        this.audit = audit;
        this.clock = clock;
    }

    /** En-tête d'un inventaire, lu (et verrouillé) avant une écriture. */
    record Entete(long id, String numero, long emplacementId, String emplacementType, StatutInventaire statut,
            Long categorieId) {
    }

    @Transactional
    public InventaireResponse creer(CreationRequest req, AppUserDetails u) {
        long emplacement = emplacementDe(u);
        Optional<String> ouvert = jdbc.sql("""
                        select numero from inventaire where emplacement_id = ? and statut in ('EN_COURS', 'SOUMIS')""")
                .param(emplacement).query(String.class).optional();
        if (ouvert.isPresent()) {
            throw new BusinessException(HttpStatus.CONFLICT, "INVENTAIRE_DEJA_OUVERT",
                    "L'inventaire " + ouvert.get() + " est déjà ouvert pour cet emplacement");
        }
        String categorie = null;
        if (req.categorieId() != null) {
            categorie = jdbc.sql("select nom from categorie where id = ?").param(req.categorieId())
                    .query(String.class).optional()
                    .orElseThrow(() -> new NotFoundException("CATEGORIE_INTROUVABLE", "Catégorie introuvable"));
        }
        Instant maintenant = Instant.now(clock);
        long n = jdbc.sql("select nextval('inventaire_numero_seq')").query(Long.class).single();
        String numero = "INV-%d-%05d".formatted(maintenant.atZone(ClockConfig.ZONE).getYear(), n);
        long id = jdbc.sql("""
                        insert into inventaire (numero, emplacement_id, statut, categorie_id, aveugle, note, cree_par, cree_le)
                        values (?, ?, 'EN_COURS', ?, ?, ?, ?, ?) returning id""")
                .params(numero, emplacement, req.categorieId(), Boolean.TRUE.equals(req.aveugle()), texte(req.note()),
                        u.id(), Timestamp.from(maintenant))
                .query(Long.class).single();
        int lignes = jdbc.sql("""
                        insert into ligne_inventaire (inventaire_id, lot_id, quantite_theorique)
                        select :id, s.lot_id, s.quantite
                        from stock s join lot l on l.id = s.lot_id join produit p on p.id = l.produit_id
                        where s.emplacement_id = :emplacement and s.quantite > 0
                          and (cast(:categorie as bigint) is null or p.categorie_id = :categorie)""")
                .param("id", id).param("emplacement", emplacement).param("categorie", req.categorieId())
                .update();
        audit.journaliser(u.id(), "CREATION_INVENTAIRE", DOCUMENT, id, numero,
                lignes + " lots à compter" + (categorie != null ? ", catégorie " + categorie : "")
                        + (Boolean.TRUE.equals(req.aveugle()) ? ", comptage à l'aveugle" : ""));
        return lectures.detail(id, u);
    }

    /** Saisie de la quantité comptée d'une ligne, ou de la raison de son écart. */
    @Transactional
    public LigneInventaireResponse modifierLigne(long id, long ligneId, ComptageRequest req, AppUserDetails u) {
        Entete e = charger(id, u);
        record Ligne(Integer comptee, String motif) {
        }
        Ligne l = jdbc.sql("select quantite_comptee, motif_ecart from ligne_inventaire where id = ? and inventaire_id = ?")
                .params(ligneId, id)
                .query((rs, i) -> new Ligne((Integer) rs.getObject("quantite_comptee"), rs.getString("motif_ecart")))
                .optional()
                .orElseThrow(() -> new NotFoundException("LIGNE_INCONNUE", "Cette ligne ne fait pas partie de l'inventaire"));
        boolean quantiteChange = !java.util.Objects.equals(l.comptee(), req.quantiteComptee());
        if (e.statut() == StatutInventaire.EN_COURS) {
            exigerCompteur(e, u);
        } else if (e.statut() == StatutInventaire.SOUMIS && valideur(u) && !quantiteChange) {
            // Le valideur complète la raison des écarts après enquête, sans toucher au comptage.
        } else {
            throw ferme(e);
        }
        if (quantiteChange) {
            jdbc.sql("""
                            update ligne_inventaire set quantite_comptee = ?, motif_ecart = ?, compte_par = ?, compte_le = ?
                            where id = ?""")
                    .params(req.quantiteComptee(), texte(req.motifEcart()),
                            req.quantiteComptee() == null ? null : u.id(),
                            req.quantiteComptee() == null ? null : Timestamp.from(Instant.now(clock)), ligneId)
                    .update();
        } else {
            jdbc.sql("update ligne_inventaire set motif_ecart = ? where id = ?").params(texte(req.motifEcart()), ligneId)
                    .update();
        }
        return lectures.ligne(id, ligneId, u);
    }

    /** Lecture au scanner ou ajout manuel : la quantité s'ajoute au comptage du lot. */
    @Transactional
    public LigneInventaireResponse ajouter(long id, AjoutRequest req, AppUserDetails u) {
        Entete e = charger(id, u);
        if (e.statut() != StatutInventaire.EN_COURS) {
            throw ferme(e);
        }
        exigerCompteur(e, u);
        record Lot(long categorieId, String libelle) {
        }
        Lot lot = jdbc.sql("""
                        select p.categorie_id, p.nom || ' (lot ' || l.numero || ')' as libelle
                        from lot l join produit p on p.id = l.produit_id where l.id = ?""")
                .param(req.lotId())
                .query((rs, i) -> new Lot(rs.getLong("categorie_id"), rs.getString("libelle")))
                .optional().orElseThrow(() -> new NotFoundException("LOT_INTROUVABLE", "Lot introuvable"));
        if (e.categorieId() != null && e.categorieId() != lot.categorieId()) {
            throw new BusinessException(HttpStatus.CONFLICT, "LOT_HORS_INVENTAIRE",
                    lot.libelle() + " n'appartient pas à la catégorie de cet inventaire");
        }
        Timestamp maintenant = Timestamp.from(Instant.now(clock));
        Optional<Long> ligne = jdbc.sql("select id from ligne_inventaire where inventaire_id = ? and lot_id = ? for update")
                .params(id, req.lotId()).query(Long.class).optional();
        long ligneId;
        if (ligne.isPresent()) {
            ligneId = ligne.get();
            jdbc.sql("""
                            update ligne_inventaire set quantite_comptee = coalesce(quantite_comptee, 0) + ?,
                                   compte_par = ?, compte_le = ?
                            where id = ?""")
                    .params(req.quantite(), u.id(), maintenant, ligneId).update();
        } else {
            // Lot trouvé sur l'étagère mais absent de la photo du stock : on attend ce que le système enregistre.
            ligneId = jdbc.sql("""
                            insert into ligne_inventaire (inventaire_id, lot_id, quantite_theorique, quantite_comptee,
                                                          compte_par, compte_le)
                            values (?, ?, coalesce((select quantite from stock where lot_id = ? and emplacement_id = ?), 0),
                                    ?, ?, ?)
                            returning id""")
                    .params(id, req.lotId(), req.lotId(), e.emplacementId(), req.quantite(), u.id(), maintenant)
                    .query(Long.class).single();
        }
        return lectures.ligne(id, ligneId, u);
    }

    /** Ce qui n'a pas été trouvé en rayon compte zéro. */
    @Transactional
    public InventaireResponse nonComptesAZero(long id, AppUserDetails u) {
        Entete e = charger(id, u);
        if (e.statut() != StatutInventaire.EN_COURS) {
            throw ferme(e);
        }
        exigerCompteur(e, u);
        jdbc.sql("""
                        update ligne_inventaire set quantite_comptee = 0, compte_par = ?, compte_le = ?
                        where inventaire_id = ? and quantite_comptee is null""")
                .params(u.id(), Timestamp.from(Instant.now(clock)), id).update();
        return lectures.detail(id, u);
    }

    @Transactional
    public InventaireResponse soumettre(long id, AppUserDetails u) {
        Entete e = charger(id, u);
        if (e.statut() != StatutInventaire.EN_COURS) {
            throw ferme(e);
        }
        exigerCompteur(e, u);
        exigerComptageComplet(id);
        jdbc.sql("update inventaire set statut = 'SOUMIS', soumis_par = ?, soumis_le = ? where id = ?")
                .params(u.id(), Timestamp.from(Instant.now(clock)), id).update();
        audit.journaliser(u.id(), "SOUMISSION_INVENTAIRE", DOCUMENT, id, e.numero(), "Comptage soumis pour validation");
        return lectures.detail(id, u);
    }

    /**
     * Validation : chaque écart devient un mouvement AJUSTEMENT_INVENTAIRE appliqué au stock actuel du lot.
     * Un pharmacien qui a compté lui-même peut valider sans soumettre d'abord.
     */
    @Transactional
    public InventaireResponse valider(long id, AppUserDetails u) {
        Entete e = charger(id, u);
        exigerValideur(u);
        if (e.statut() != StatutInventaire.EN_COURS && e.statut() != StatutInventaire.SOUMIS) {
            throw ferme(e);
        }
        exigerComptageComplet(id);
        record Ligne(long id, long lotId, String libelle, int theorique, int comptee, String motif) {
            int ecart() {
                return comptee - theorique;
            }
        }
        List<Ligne> lignes = jdbc.sql("""
                        select li.id, li.lot_id, p.nom || ' (lot ' || l.numero || ')' as libelle, li.quantite_theorique,
                               li.quantite_comptee, li.motif_ecart
                        from ligne_inventaire li join lot l on l.id = li.lot_id join produit p on p.id = l.produit_id
                        where li.inventaire_id = ? order by li.id""")
                .param(id)
                .query((rs, i) -> new Ligne(rs.getLong("id"), rs.getLong("lot_id"), rs.getString("libelle"),
                        rs.getInt("quantite_theorique"), rs.getInt("quantite_comptee"), rs.getString("motif_ecart")))
                .list();
        List<Ligne> sansMotif = lignes.stream().filter(l -> l.ecart() != 0 && l.motif() == null).toList();
        if (!sansMotif.isEmpty()) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "MOTIF_ECART_REQUIS",
                    "Indiquez la raison de chaque écart (" + sansMotif.size() + " sans raison, dont "
                            + sansMotif.get(0).libelle() + ")");
        }
        StringBuilder resume = new StringBuilder();
        int ecarts = 0;
        for (Ligne l : lignes) {
            int avant = jdbc.sql("select quantite from stock where lot_id = ? and emplacement_id = ? for update")
                    .params(l.lotId(), e.emplacementId()).query(Integer.class).optional().orElse(0);
            int apres = avant + l.ecart();
            if (apres < 0) {
                throw new BusinessException(HttpStatus.CONFLICT, "STOCK_INSUFFISANT",
                        "Le stock de " + l.libelle() + " a baissé pendant le comptage (" + avant
                                + " restant) : renvoyez la ligne au comptage");
            }
            if (l.ecart() > 0) {
                stock.enregistrer(new MouvementCommand(MouvementType.AJUSTEMENT_INVENTAIRE, l.lotId(), l.ecart(), null,
                        e.emplacementId(), DOCUMENT, id), u.id());
            } else if (l.ecart() < 0) {
                stock.enregistrer(new MouvementCommand(MouvementType.AJUSTEMENT_INVENTAIRE, l.lotId(), -l.ecart(),
                        e.emplacementId(), null, DOCUMENT, id), u.id());
            }
            jdbc.sql("update ligne_inventaire set quantite_avant = ?, quantite_apres = ? where id = ?")
                    .params(avant, apres, l.id()).update();
            if (l.ecart() != 0) {
                ecarts++;
                resume.append(l.libelle()).append(' ').append(l.ecart() > 0 ? "+" : "").append(l.ecart())
                        .append(" (").append(avant).append(" → ").append(apres).append(", ").append(l.motif())
                        .append("); ");
            }
        }
        jdbc.sql("update inventaire set statut = 'VALIDE', valide_par = ?, valide_le = ? where id = ?")
                .params(u.id(), Timestamp.from(Instant.now(clock)), id).update();
        audit.journaliser(u.id(), "VALIDATION_INVENTAIRE", DOCUMENT, id, e.numero(),
                lignes.size() + " lots comptés, " + ecarts + " écarts régularisés" + (ecarts > 0 ? " : " + resume : ""));
        return lectures.detail(id, u);
    }

    /** Le valideur renvoie l'inventaire au comptage (recompter un lot, vérifier un écart). */
    @Transactional
    public InventaireResponse renvoyer(long id, String motif, AppUserDetails u) {
        Entete e = charger(id, u);
        exigerValideur(u);
        if (e.statut() != StatutInventaire.SOUMIS) {
            throw new BusinessException(HttpStatus.CONFLICT, "INVENTAIRE_NON_SOUMIS",
                    "L'inventaire " + e.numero() + " n'est pas en attente de validation");
        }
        jdbc.sql("""
                        update inventaire set statut = 'EN_COURS', motif_renvoi = ?, soumis_par = null, soumis_le = null
                        where id = ?""")
                .params(motif.strip(), id).update();
        audit.journaliser(u.id(), "RENVOI_INVENTAIRE", DOCUMENT, id, e.numero(), motif.strip());
        return lectures.detail(id, u);
    }

    /** Abandon : le stock ne change pas. Celui qui compte peut annuler tant que le comptage n'est pas soumis. */
    @Transactional
    public InventaireResponse annuler(long id, String motif, AppUserDetails u) {
        Entete e = charger(id, u);
        if (e.statut() != StatutInventaire.EN_COURS && e.statut() != StatutInventaire.SOUMIS) {
            throw ferme(e);
        }
        if (!valideur(u)) {
            if (e.statut() != StatutInventaire.EN_COURS) {
                throw new BusinessException(HttpStatus.FORBIDDEN, "ACCES_REFUSE",
                        "Seul un pharmacien peut annuler un inventaire soumis");
            }
            exigerCompteur(e, u);
        }
        jdbc.sql("update inventaire set statut = 'ANNULE', annule_par = ?, annule_le = ?, motif_annulation = ? where id = ?")
                .params(u.id(), Timestamp.from(Instant.now(clock)), motif.strip(), id).update();
        audit.journaliser(u.id(), "ANNULATION_INVENTAIRE", DOCUMENT, id, e.numero(), motif.strip());
        return lectures.detail(id, u);
    }

    private Entete charger(long id, AppUserDetails u) {
        Entete e = jdbc.sql("""
                        select i.id, i.numero, i.emplacement_id, e.type, i.statut, i.categorie_id
                        from inventaire i join emplacement e on e.id = i.emplacement_id
                        where i.id = ? for update of i""")
                .param(id)
                .query((rs, i) -> new Entete(rs.getLong("id"), rs.getString("numero"), rs.getLong("emplacement_id"),
                        rs.getString("type"), StatutInventaire.valueOf(rs.getString("statut")),
                        (Long) rs.getObject("categorie_id", Long.class)))
                .optional().orElseThrow(InventaireService::introuvable);
        if (u.estSatellite() && e.emplacementId() != u.emplacementId()) {
            throw introuvable();
        }
        return e;
    }

    /** Une pharmacie compte son stock ; la centrale (sauf la consultation) compte le stock central. */
    private void exigerCompteur(Entete e, AppUserDetails u) {
        boolean ok = u.estSatellite()
                ? e.emplacementId() == u.emplacementId()
                : u.role() != Role.CONSULTATION && "CENTRAL".equals(e.emplacementType());
        if (!ok) {
            throw new BusinessException(HttpStatus.FORBIDDEN, "ACCES_REFUSE",
                    "Le comptage de cet inventaire revient à la pharmacie concernée");
        }
    }

    private void exigerValideur(AppUserDetails u) {
        if (!valideur(u)) {
            throw new BusinessException(HttpStatus.FORBIDDEN, "ACCES_REFUSE",
                    "Seul un pharmacien ou un administrateur valide un inventaire");
        }
    }

    static boolean valideur(AppUserDetails u) {
        return u.role() == Role.ADMIN || u.role() == Role.PHARMACIEN;
    }

    private void exigerComptageComplet(long id) {
        long restants = jdbc.sql("select count(*) from ligne_inventaire where inventaire_id = ? and quantite_comptee is null")
                .param(id).query(Long.class).single();
        if (restants > 0) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "COMPTAGE_INCOMPLET",
                    restants + " lot(s) ne sont pas encore comptés");
        }
    }

    private long emplacementDe(AppUserDetails u) {
        if (u.estSatellite()) {
            if (u.emplacementId() == null) {
                throw new BusinessException(HttpStatus.FORBIDDEN, "ACCES_REFUSE", "Accès refusé");
            }
            boolean actif = jdbc.sql("select actif from emplacement where id = ?").param(u.emplacementId())
                    .query(Boolean.class).single();
            if (!actif) {
                throw new BusinessException(HttpStatus.CONFLICT, "PHARMACIE_INACTIVE", "Votre pharmacie est désactivée");
            }
            return u.emplacementId();
        }
        if (u.role() == Role.CONSULTATION) {
            throw new BusinessException(HttpStatus.FORBIDDEN, "ACCES_REFUSE", "Accès refusé");
        }
        return emplacements.central().getId();
    }

    private static BusinessException ferme(Entete e) {
        return new BusinessException(HttpStatus.CONFLICT, "INVENTAIRE_FERME",
                "L'inventaire " + e.numero() + " n'est plus modifiable à cette étape");
    }

    static NotFoundException introuvable() {
        return new NotFoundException("INVENTAIRE_INTROUVABLE", "Inventaire introuvable");
    }

    private static String texte(String s) {
        return s == null || s.isBlank() ? null : s.strip();
    }
}
