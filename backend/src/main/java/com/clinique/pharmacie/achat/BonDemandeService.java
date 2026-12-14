package com.clinique.pharmacie.achat;

import com.clinique.pharmacie.audit.AuditService;
import com.clinique.pharmacie.achat.BonDemandeDtos.BonRequest;
import com.clinique.pharmacie.achat.BonDemandeDtos.BonResponse;
import com.clinique.pharmacie.achat.BonDemandeDtos.BonResumeResponse;
import com.clinique.pharmacie.achat.BonDemandeDtos.LigneBonRequest;
import com.clinique.pharmacie.achat.BonDemandeDtos.LigneBonResponse;
import com.clinique.pharmacie.achat.BonDemandeDtos.ReceptionLieeResponse;
import com.clinique.pharmacie.common.BusinessException;
import com.clinique.pharmacie.common.NotFoundException;
import com.clinique.pharmacie.common.PageResponse;
import com.clinique.pharmacie.fournisseur.Fournisseur;
import com.clinique.pharmacie.fournisseur.FournisseurRepository;
import com.clinique.pharmacie.produit.Produit;
import com.clinique.pharmacie.produit.ProduitRepository;
import com.clinique.pharmacie.reception.ModeQuantite;
import com.clinique.pharmacie.utilisateur.AppUserRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class BonDemandeService {

    /** Plafond d'unités de base par ligne, comme pour les réceptions. */
    static final int QUANTITE_MAX = 1_000_000;

    private final BonDemandeRepository bons;
    private final FournisseurRepository fournisseurs;
    private final ProduitRepository produits;
    private final AppUserRepository utilisateurs;
    private final JdbcClient jdbc;
    private final Clock clock;
    private final AuditService audit;

    BonDemandeService(BonDemandeRepository bons, FournisseurRepository fournisseurs, ProduitRepository produits,
            AppUserRepository utilisateurs, JdbcClient jdbc, Clock clock, AuditService audit) {
        this.bons = bons;
        this.fournisseurs = fournisseurs;
        this.produits = produits;
        this.utilisateurs = utilisateurs;
        this.jdbc = jdbc;
        this.clock = clock;
        this.audit = audit;
    }

    /** Type d'objet des lignes du journal d'audit écrites pour un bon de demande. */
    static final String DOCUMENT_AUDIT = "BON_DEMANDE";

    /** « Produit × quantité » de chaque ligne, pour le journal d'audit. */
    private static String lignes(BonDemande bon) {
        if (bon.getLignes().isEmpty()) {
            return "Aucun produit";
        }
        return bon.getLignes().stream()
                .map(l -> l.getProduit().getNom() + " × " + l.getQuantite()
                        + (l.getMode() == ModeQuantite.BOITE ? " boîte(s)" : ""))
                .collect(Collectors.joining(" ; "));
    }

    /** Forme enregistrée du numéro saisi : sans espaces autour, en majuscules. */
    static String normaliserNumero(String numero) {
        return numero.strip().toUpperCase(Locale.ROOT);
    }

    @Transactional
    public BonResponse creer(BonRequest req, long utilisateurId) {
        String numero = normaliserNumero(req.numero());
        if (bons.existsByNumero(numero)) {
            throw numeroExiste(numero);
        }
        BonDemande bon = new BonDemande(utilisateurs.getReferenceById(utilisateurId), Instant.now(clock));
        appliquer(bon, numero, req);
        bons.save(bon);
        bons.flush();
        audit.journaliser(utilisateurId, "CREATION_BON", DOCUMENT_AUDIT, bon.getId(), bon.getNumero(), lignes(bon));
        return detail(bon.getId());
    }

    @Transactional
    public BonResponse modifier(long id, BonRequest req) {
        BonDemande bon = verrouiller(id);
        exigerBrouillon(bon);
        String numero = normaliserNumero(req.numero());
        if (bons.existsByNumeroAndIdNot(numero, id)) {
            throw numeroExiste(numero);
        }
        String avant = bon.getNumero() + " : " + lignes(bon);
        bon.viderLignes();
        // Supprime d'abord les anciennes lignes : la même paire (bon, produit) peut revenir.
        bons.flush();
        appliquer(bon, numero, req);
        bons.flush();
        String apres = bon.getNumero() + " : " + lignes(bon);
        if (!apres.equals(avant)) {
            audit.journaliserUtilisateurCourant("MODIFICATION_BON", DOCUMENT_AUDIT, id, bon.getNumero(),
                    "Avant : " + avant + "\nAprès : " + apres);
        }
        return detail(id);
    }

    @Transactional
    public BonResponse choisirFournisseur(long id, long fournisseurId) {
        BonDemande bon = verrouiller(id);
        exigerBrouillon(bon);
        bon.choisirFournisseur(fournisseurActif(fournisseurId));
        bons.flush();
        audit.journaliserUtilisateurCourant("CHOIX_FOURNISSEUR_BON", DOCUMENT_AUDIT, id, bon.getNumero(),
                bon.getFournisseur().getNom());
        return detail(id);
    }

    @Transactional
    public BonResponse envoyer(long id) {
        BonDemande bon = verrouiller(id);
        exigerBrouillon(bon);
        if (bon.getFournisseur() == null) {
            throw new BusinessException(HttpStatus.CONFLICT, "BON_SANS_FOURNISSEUR",
                    "Choisissez le fournisseur avant de valider le bon");
        }
        if (bon.getLignes().isEmpty()) {
            throw new BusinessException(HttpStatus.CONFLICT, "BON_SANS_LIGNE", "Le bon ne contient aucun produit");
        }
        if (!bon.getFournisseur().isActif()) {
            throw fournisseurInactif(bon.getFournisseur());
        }
        for (LigneBonDemande l : bon.getLignes()) {
            if (!l.getProduit().isActif()) {
                throw produitInactif(l.getProduit());
            }
        }
        bon.envoyer(LocalDate.now(clock));
        bons.flush();
        audit.journaliserUtilisateurCourant("ENVOI_BON", DOCUMENT_AUDIT, id, bon.getNumero(),
                bon.getFournisseur().getNom() + " – " + lignes(bon));
        return detail(id);
    }

    @Transactional
    public BonResponse annuler(long id) {
        BonDemande bon = verrouiller(id);
        boolean annulable = bon.getStatut() == StatutBon.BROUILLON
                || (bon.getStatut() == StatutBon.ENVOYE && nombreReceptions(id) == 0);
        if (!annulable) {
            throw new BusinessException(HttpStatus.CONFLICT, "BON_NON_ANNULABLE",
                    "Seul un bon en brouillon, ou envoyé sans aucune réception, peut être annulé");
        }
        StatutBon statut = bon.getStatut();
        bon.changerStatut(StatutBon.ANNULE);
        bons.flush();
        audit.journaliserUtilisateurCourant("ANNULATION_BON", DOCUMENT_AUDIT, id, bon.getNumero(),
                "Statut avant annulation : " + statut);
        return detail(id);
    }

    /**
     * Clôture un bon dont le reste ne viendra pas : reçu partiellement, ou envoyé avec des livraisons qui n'ont
     * apporté que des produits hors bon (sinon il resterait « Envoyé » sans issue).
     */
    @Transactional
    public BonResponse cloturer(long id) {
        BonDemande bon = verrouiller(id);
        boolean cloturable = bon.getStatut() == StatutBon.RECU_PARTIEL
                || (bon.getStatut() == StatutBon.ENVOYE && nombreReceptions(id) > 0);
        if (!cloturable) {
            throw new BusinessException(HttpStatus.CONFLICT, "BON_NON_CLOTURABLE",
                    "Seul un bon envoyé ayant déjà reçu une livraison, sans être complet, peut être clôturé");
        }
        bon.changerStatut(StatutBon.CLOTURE);
        bons.flush();
        audit.journaliserUtilisateurCourant("CLOTURE_BON", DOCUMENT_AUDIT, id, bon.getNumero(), null);
        return detail(id);
    }

    @Transactional(readOnly = true)
    public BonResponse detail(long id) {
        BonDemande bon = bons.findDetailById(id).orElseThrow(BonDemandeService::bonIntrouvable);
        Map<Long, Integer> recus = recuParProduit(id);
        List<LigneBonResponse> lignes = bon.getLignes().stream().map(l -> {
            Produit p = l.getProduit();
            int recu = recus.getOrDefault(p.getId(), 0);
            return new LigneBonResponse(l.getId(), p.getId(), p.getCode(), p.getNom(), p.getFormeDosage(),
                    p.getUniteBase(), p.getUnitesParBoite(), l.getMode(), l.getQuantite(), l.getQuantiteUnites(),
                    recu, Math.max(0, l.getQuantiteUnites() - recu));
        }).toList();
        List<ReceptionLieeResponse> receptions = jdbc.sql("""
                        select id, numero, date_reception from reception
                        where bon_demande_id = ? order by date_reception, id""")
                .param(id)
                .query((rs, i) -> new ReceptionLieeResponse(rs.getLong("id"), rs.getString("numero"),
                        rs.getObject("date_reception", LocalDate.class)))
                .list();
        Fournisseur f = bon.getFournisseur();
        return new BonResponse(bon.getId(), bon.getNumero(), bon.getDateBon(), bon.getDateEnvoi(), bon.getStatut(),
                f == null ? null : f.getId(), f == null ? null : f.getNom(), bon.getNote(),
                bon.getCreePar().getNomComplet(), lignes, receptions);
    }

    /**
     * Statut d'un bon après une réception : reçu quand chaque ligne est couverte, reçu partiellement dès qu'une
     * ligne du bon a commencé à arriver, envoyé sinon (seuls des produits hors bon ont été livrés).
     */
    @Transactional
    public void recalculerStatut(long bonId) {
        BonDemande bon = verrouiller(bonId);
        Map<Long, Integer> recus = recuParProduit(bonId);
        boolean tout = bon.getLignes().stream()
                .allMatch(l -> recus.getOrDefault(l.getProduit().getId(), 0) >= l.getQuantiteUnites());
        boolean commence = bon.getLignes().stream()
                .anyMatch(l -> recus.getOrDefault(l.getProduit().getId(), 0) > 0);
        bon.changerStatut(tout ? StatutBon.RECU : commence ? StatutBon.RECU_PARTIEL : StatutBon.ENVOYE);
        bons.flush();
    }

    /** Bon à imprimer : jamais annulé, toujours avec un fournisseur (un brouillon sort en aperçu). */
    @Transactional(readOnly = true)
    public BonResponse pourImpression(long id) {
        BonResponse bon = detail(id);
        if (bon.statut() == StatutBon.ANNULE) {
            throw new BusinessException(HttpStatus.CONFLICT, "BON_ANNULE", "Un bon annulé ne s'imprime pas");
        }
        if (bon.fournisseurId() == null) {
            throw new BusinessException(HttpStatus.CONFLICT, "BON_SANS_FOURNISSEUR",
                    "Choisissez le fournisseur avant d'imprimer le bon");
        }
        return bon;
    }

    /** Unités de base reçues pour chaque produit, sur toutes les réceptions rattachées au bon. */
    @Transactional(readOnly = true)
    public Map<Long, Integer> recuParProduit(long bonId) {
        Map<Long, Integer> recus = new HashMap<>();
        jdbc.sql("""
                        select l.produit_id, sum(l.quantite_unites) as recu
                        from ligne_reception l
                        join reception r on r.id = l.reception_id
                        where r.bon_demande_id = ?
                        group by l.produit_id""")
                .param(bonId)
                .query(rs -> {
                    recus.put(rs.getLong("produit_id"), rs.getInt("recu"));
                });
        return recus;
    }

    @Transactional(readOnly = true)
    public PageResponse<BonResumeResponse> lister(List<StatutBon> statuts, Long fournisseurId, String q, int page,
            int size) {
        List<String> conditions = new ArrayList<>();
        Map<String, Object> params = new HashMap<>();
        if (statuts != null && !statuts.isEmpty()) {
            conditions.add("b.statut in (:statuts)");
            params.put("statuts", statuts.stream().map(Enum::name).toList());
        }
        if (fournisseurId != null) {
            conditions.add("b.fournisseur_id = :fournisseur");
            params.put("fournisseur", fournisseurId);
        }
        if (q != null && !q.isBlank()) {
            conditions.add("lower(b.numero) like :q");
            params.put("q", "%" + q.strip().toLowerCase(Locale.ROOT) + "%");
        }
        String where = conditions.isEmpty() ? "" : " where " + String.join(" and ", conditions);
        long total = jdbc.sql("select count(*) from bon_demande b" + where).params(params).query(Long.class).single();
        Pageable pageable = PageResponse.pageable(page, size, Sort.unsorted());
        List<BonResumeResponse> contenu = jdbc.sql("select b.id, b.numero, b.date_bon, b.date_envoi, b.statut,"
                        + " f.nom as fournisseur,"
                        + " (select count(*) from ligne_bon_demande l where l.bon_demande_id = b.id) as nombre"
                        + " from bon_demande b left join fournisseur f on f.id = b.fournisseur_id" + where
                        + " order by b.date_bon desc, b.id desc limit :limite offset :decalage")
                .params(params)
                .param("limite", pageable.getPageSize())
                .param("decalage", pageable.getOffset())
                .query((rs, i) -> new BonResumeResponse(rs.getLong("id"), rs.getString("numero"),
                        rs.getObject("date_bon", LocalDate.class), rs.getObject("date_envoi", LocalDate.class),
                        StatutBon.valueOf(rs.getString("statut")), rs.getString("fournisseur"), rs.getInt("nombre")))
                .list();
        return new PageResponse<>(contenu, total, pageable.getPageNumber(), pageable.getPageSize());
    }

    private void appliquer(BonDemande bon, String numero, BonRequest req) {
        if (req.dateBon().isAfter(LocalDate.now(clock))) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "DATE_BON_FUTURE",
                    "La date du bon ne peut pas être dans le futur");
        }
        // Le fournisseur déjà choisi reste accepté même s'il a été désactivé depuis : l'envoi le refusera, mais le
        // brouillon reste modifiable (sinon il faudrait l'annuler et perdre son numéro de carnet).
        Fournisseur actuel = bon.getFournisseur();
        Fournisseur fournisseur = req.fournisseurId() == null ? null
                : actuel != null && actuel.getId().equals(req.fournisseurId()) ? actuel
                : fournisseurActif(req.fournisseurId());
        String note = req.note() == null || req.note().isBlank() ? null : req.note().strip();
        bon.modifierEntete(numero, req.dateBon(), fournisseur, note);

        Map<Long, Produit> parId = produits.findAllById(req.lignes().stream().map(LigneBonRequest::produitId).toList())
                .stream().collect(Collectors.toMap(Produit::getId, Function.identity()));
        Set<Long> dejaVus = new HashSet<>();
        for (LigneBonRequest l : req.lignes()) {
            Produit p = parId.get(l.produitId());
            if (p == null) {
                throw new NotFoundException("PRODUIT_INTROUVABLE", "Produit introuvable");
            }
            if (!p.isActif()) {
                throw produitInactif(p);
            }
            if (!dejaVus.add(p.getId())) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "LIGNES_EN_DOUBLE",
                        p.getNom() + " apparaît sur plusieurs lignes");
            }
            long unites = l.mode() == ModeQuantite.BOITE ? (long) l.quantite() * p.getUnitesParBoite() : l.quantite();
            if (unites > QUANTITE_MAX) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "QUANTITE_INVALIDE",
                        "Quantité trop grande pour " + p.getNom());
            }
            bon.ajouter(new LigneBonDemande(bon, p, l.mode(), l.quantite(), (int) unites));
        }
    }

    /**
     * Charge le bon verrouillé jusqu'à la fin de la transaction : une réception, une annulation ou une clôture
     * simultanées sur le même bon passent l'une après l'autre et chacune décide sur le statut laissé par l'autre.
     */
    private BonDemande verrouiller(long id) {
        return bons.findVerrouilleById(id).orElseThrow(BonDemandeService::bonIntrouvable);
    }

    private Fournisseur fournisseurActif(long fournisseurId) {
        Fournisseur f = fournisseurs.findById(fournisseurId)
                .orElseThrow(() -> new NotFoundException("FOURNISSEUR_INTROUVABLE", "Fournisseur introuvable"));
        if (!f.isActif()) {
            throw fournisseurInactif(f);
        }
        return f;
    }

    private long nombreReceptions(long bonId) {
        return jdbc.sql("select count(*) from reception where bon_demande_id = ?").param(bonId)
                .query(Long.class).single();
    }

    private static void exigerBrouillon(BonDemande bon) {
        if (bon.getStatut() != StatutBon.BROUILLON) {
            throw new BusinessException(HttpStatus.CONFLICT, "BON_NON_MODIFIABLE",
                    "Le bon " + bon.getNumero() + " a déjà été validé : il ne peut plus être modifié");
        }
    }

    static NotFoundException bonIntrouvable() {
        return new NotFoundException("BON_INTROUVABLE", "Bon de demande introuvable");
    }

    private static BusinessException numeroExiste(String numero) {
        return new BusinessException(HttpStatus.CONFLICT, "BON_NUMERO_EXISTE",
                "Le numéro " + numero + " est déjà utilisé par un autre bon");
    }

    private static BusinessException fournisseurInactif(Fournisseur f) {
        return new BusinessException(HttpStatus.CONFLICT, "FOURNISSEUR_INACTIF",
                "Le fournisseur " + f.getNom() + " est désactivé");
    }

    private static BusinessException produitInactif(Produit p) {
        return new BusinessException(HttpStatus.CONFLICT, "PRODUIT_INACTIF", "Le produit " + p.getNom() + " est désactivé");
    }
}
