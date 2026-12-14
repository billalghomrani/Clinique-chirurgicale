package com.clinique.pharmacie.reception;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import com.clinique.pharmacie.audit.AuditService;
import com.clinique.pharmacie.achat.BonDemande;
import com.clinique.pharmacie.achat.BonDemandeRepository;
import com.clinique.pharmacie.achat.BonDemandeService;
import com.clinique.pharmacie.achat.StatutBon;
import com.clinique.pharmacie.common.BusinessException;
import com.clinique.pharmacie.common.NotFoundException;
import com.clinique.pharmacie.common.PageResponse;
import com.clinique.pharmacie.fournisseur.Fournisseur;
import com.clinique.pharmacie.fournisseur.FournisseurRepository;
import com.clinique.pharmacie.produit.Produit;
import com.clinique.pharmacie.produit.ProduitRepository;
import com.clinique.pharmacie.reception.ReceptionDtos.CreerReceptionRequest;
import com.clinique.pharmacie.reception.ReceptionDtos.LigneRequest;
import com.clinique.pharmacie.reception.ReceptionDtos.ReceptionResponse;
import com.clinique.pharmacie.reception.ReceptionDtos.ReceptionResumeResponse;
import com.clinique.pharmacie.stock.Lot;
import com.clinique.pharmacie.stock.LotService;
import com.clinique.pharmacie.stock.MouvementCommand;
import com.clinique.pharmacie.stock.MouvementType;
import com.clinique.pharmacie.stock.StockService;
import com.clinique.pharmacie.structure.EmplacementRepository;
import com.clinique.pharmacie.utilisateur.AppUserRepository;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ReceptionService {

    /** Plafond d'unités de base par ligne : au-delà, c'est presque sûrement une erreur de saisie. */
    static final int QUANTITE_MAX = 1_000_000;
    static final String DOCUMENT = "RECEPTION";

    private final ReceptionRepository receptions;
    private final FournisseurRepository fournisseurs;
    private final ProduitRepository produits;
    private final AppUserRepository utilisateurs;
    private final EmplacementRepository emplacements;
    private final LotService lots;
    private final StockService stock;
    private final BonDemandeRepository bonsRepository;
    private final BonDemandeService bons;
    private final JdbcClient jdbc;
    private final Clock clock;
    private final AuditService audit;

    ReceptionService(ReceptionRepository receptions, FournisseurRepository fournisseurs, ProduitRepository produits,
            AppUserRepository utilisateurs, EmplacementRepository emplacements, LotService lots, StockService stock,
            BonDemandeRepository bonsRepository, BonDemandeService bons, JdbcClient jdbc, Clock clock,
            AuditService audit) {
        this.bonsRepository = bonsRepository;
        this.bons = bons;
        this.receptions = receptions;
        this.fournisseurs = fournisseurs;
        this.produits = produits;
        this.utilisateurs = utilisateurs;
        this.emplacements = emplacements;
        this.lots = lots;
        this.stock = stock;
        this.jdbc = jdbc;
        this.clock = clock;
        this.audit = audit;
    }

    private record LignePreparee(Produit produit, String numeroLot, LocalDate peremption, int unites,
            BigDecimal prixUnitaire, CodeSource codeSource) {
    }

    /** Enregistre la réception entière ou rien : toutes les lignes sont contrôlées avant la première écriture. */
    @Transactional
    public ReceptionResponse creer(CreerReceptionRequest req, long utilisateurId) {
        LocalDate aujourdhui = LocalDate.now(clock);
        if (req.dateReception().isAfter(aujourdhui)) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "DATE_RECEPTION_FUTURE",
                    "La date de réception ne peut pas être dans le futur");
        }
        Fournisseur fournisseur = fournisseurs.findById(req.fournisseurId())
                .orElseThrow(() -> new NotFoundException("FOURNISSEUR_INTROUVABLE", "Fournisseur introuvable"));
        if (!fournisseur.isActif()) {
            throw new BusinessException(HttpStatus.CONFLICT, "FOURNISSEUR_INACTIF",
                    "Le fournisseur " + fournisseur.getNom() + " est désactivé");
        }
        BonDemande bon = req.bonDemandeId() == null ? null : bonReceptionnable(req.bonDemandeId(), fournisseur);
        List<LignePreparee> lignes = preparer(req.lignes(), aujourdhui);

        long sequence = jdbc.sql("select nextval('reception_numero_seq')").query(Long.class).single();
        String numero = "REC-%d-%05d".formatted(req.dateReception().getYear(), sequence);
        String bl = req.numeroBl() == null || req.numeroBl().isBlank() ? null : req.numeroBl().strip();
        Reception reception = receptions.save(new Reception(numero, fournisseur, bl, req.dateReception(),
                utilisateurs.getReferenceById(utilisateurId), bon));

        long central = emplacements.central().getId();
        for (LignePreparee l : lignes) {
            Lot lot = lots.trouverOuCreer(l.produit(), l.numeroLot(), l.peremption(), l.prixUnitaire(), l.unites());
            stock.enregistrer(new MouvementCommand(MouvementType.RECEPTION, lot.getId(), l.unites(), null, central,
                    DOCUMENT, reception.getId()), utilisateurId);
            reception.ajouter(new LigneReception(reception, l.produit(), lot, l.unites(), l.prixUnitaire(),
                    l.codeSource()));
        }
        receptions.flush();
        if (bon != null) {
            bons.recalculerStatut(bon.getId());
        }
        audit.journaliser(utilisateurId, "CREATION_RECEPTION", DOCUMENT, reception.getId(), numero,
                fournisseur.getNom() + (bl == null ? "" : ", BL " + bl) + (bon == null ? "" : ", bon " + bon.getNumero())
                        + " – " + lignes.stream()
                                .map(l -> l.produit().getNom() + " lot " + l.numeroLot() + " × " + l.unites())
                                .collect(Collectors.joining(" ; ")));
        return ReceptionResponse.of(reception);
    }

    /** Verrouille le bon : deux réceptions simultanées sur le même bon recalculent son statut l'une après l'autre. */
    private BonDemande bonReceptionnable(long bonId, Fournisseur fournisseur) {
        BonDemande bon = bonsRepository.findVerrouilleById(bonId)
                .orElseThrow(() -> new NotFoundException("BON_INTROUVABLE", "Bon de demande introuvable"));
        if (bon.getFournisseur() == null || !bon.getFournisseur().getId().equals(fournisseur.getId())) {
            throw new BusinessException(HttpStatus.CONFLICT, "BON_AUTRE_FOURNISSEUR",
                    "Le bon " + bon.getNumero() + " n'est pas adressé à " + fournisseur.getNom());
        }
        if (bon.getStatut() != StatutBon.ENVOYE && bon.getStatut() != StatutBon.RECU_PARTIEL) {
            throw new BusinessException(HttpStatus.CONFLICT, "BON_NON_RECEPTIONNABLE",
                    "Le bon " + bon.getNumero() + " n'attend plus de livraison");
        }
        return bon;
    }

    private List<LignePreparee> preparer(List<LigneRequest> demandes, LocalDate aujourdhui) {
        Map<Long, Produit> parId = produits.findAllById(demandes.stream().map(LigneRequest::produitId).toList())
                .stream().collect(Collectors.toMap(Produit::getId, Function.identity()));
        Set<String> dejaVues = new HashSet<>();
        List<LignePreparee> lignes = new ArrayList<>();
        for (LigneRequest l : demandes) {
            Produit p = parId.get(l.produitId());
            if (p == null) {
                throw new NotFoundException("PRODUIT_INTROUVABLE", "Produit introuvable");
            }
            if (!p.isActif()) {
                throw new BusinessException(HttpStatus.CONFLICT, "PRODUIT_INACTIF",
                        "Le produit " + p.getNom() + " est désactivé");
            }
            if (l.datePeremption().isBefore(aujourdhui)) {
                throw new BusinessException(HttpStatus.CONFLICT, "PRODUIT_PERIME",
                        "Le lot " + l.numeroLot().strip() + " de " + p.getNom() + " est périmé");
            }
            String numeroLot = LotService.normaliserNumero(l.numeroLot());
            if (!dejaVues.add(p.getId() + "|" + numeroLot)) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "LIGNES_EN_DOUBLE",
                        "Le lot " + numeroLot + " de " + p.getNom() + " apparaît sur plusieurs lignes");
            }
            boolean boite = l.mode() == ModeQuantite.BOITE;
            long unites = boite ? (long) l.quantite() * p.getUnitesParBoite() : l.quantite();
            if (unites > QUANTITE_MAX) {
                throw new BusinessException(HttpStatus.BAD_REQUEST, "QUANTITE_INVALIDE",
                        "Quantité trop grande pour " + p.getNom());
            }
            BigDecimal prix = boite
                    ? l.prixUnitaire().divide(BigDecimal.valueOf(p.getUnitesParBoite()), 4, RoundingMode.HALF_UP)
                    : l.prixUnitaire().setScale(4, RoundingMode.HALF_UP);
            lignes.add(new LignePreparee(p, numeroLot, l.datePeremption(), (int) unites, prix, l.codeSource()));
        }
        return lignes;
    }

    @Transactional(readOnly = true)
    public ReceptionResponse detail(long id) {
        return receptions.findDetailById(id).map(ReceptionResponse::of)
                .orElseThrow(() -> new NotFoundException("RECEPTION_INTROUVABLE", "Réception introuvable"));
    }

    @Transactional(readOnly = true)
    public PageResponse<ReceptionResumeResponse> lister(Long fournisseurId, int page, int size) {
        Map<String, Object> params = new HashMap<>();
        String where = "";
        if (fournisseurId != null) {
            where = " where r.fournisseur_id = :fournisseur";
            params.put("fournisseur", fournisseurId);
        }
        long total = jdbc.sql("select count(*) from reception r" + where).params(params).query(Long.class).single();
        Pageable pageable = PageResponse.pageable(page, size, Sort.unsorted());
        List<ReceptionResumeResponse> contenu = jdbc.sql("""
                        select r.id, r.numero, r.date_reception, f.nom, r.numero_bl, count(l.id) as nombre,
                               coalesce(sum(l.quantite_unites * l.prix_achat_unitaire), 0) as valeur,
                               b.numero as bon_numero
                        from reception r
                        join fournisseur f on f.id = r.fournisseur_id
                        left join bon_demande b on b.id = r.bon_demande_id
                        left join ligne_reception l on l.reception_id = r.id
                        """ + where + """
                         group by r.id, f.nom, b.numero
                        order by r.date_reception desc, r.id desc
                        limit :limite offset :decalage""")
                .params(params)
                .param("limite", pageable.getPageSize())
                .param("decalage", pageable.getOffset())
                .query((rs, i) -> new ReceptionResumeResponse(rs.getLong("id"), rs.getString("numero"),
                        rs.getObject("date_reception", LocalDate.class), rs.getString("nom"),
                        rs.getString("numero_bl"), rs.getInt("nombre"),
                        rs.getBigDecimal("valeur").setScale(2, RoundingMode.HALF_UP), rs.getString("bon_numero")))
                .list();
        return new PageResponse<>(contenu, total, pageable.getPageNumber(), pageable.getPageSize());
    }
}
