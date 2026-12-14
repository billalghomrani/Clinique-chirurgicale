package com.clinique.pharmacie.produit;

import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;

import com.clinique.pharmacie.audit.AuditService;
import com.clinique.pharmacie.categorie.Categorie;
import com.clinique.pharmacie.categorie.CategorieRepository;
import com.clinique.pharmacie.code.BarcodeDecoder;
import com.clinique.pharmacie.code.BarcodeType;
import com.clinique.pharmacie.code.CodeFabricantType;
import com.clinique.pharmacie.code.DecodedBarcode;
import com.clinique.pharmacie.common.BusinessException;
import com.clinique.pharmacie.common.NotFoundException;
import com.clinique.pharmacie.common.PageResponse;
import com.clinique.pharmacie.produit.ProduitDtos.CodeFabricantResponse;
import com.clinique.pharmacie.produit.ProduitDtos.ProduitRequest;
import com.clinique.pharmacie.produit.ProduitDtos.ProduitResponse;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ProduitService {

    /** Clé fabricant normalisée, telle que stockée dans code_fabricant. */
    public record CleFabricant(String code, CodeFabricantType type) {
    }

    private final ProduitRepository produits;
    private final CodeFabricantRepository codes;
    private final CategorieRepository categories;
    private final AuditService audit;

    ProduitService(ProduitRepository produits, CodeFabricantRepository codes, CategorieRepository categories,
            AuditService audit) {
        this.produits = produits;
        this.codes = codes;
        this.categories = categories;
        this.audit = audit;
    }

    /** Type d'objet des lignes du journal d'audit écrites pour un produit. */
    static final String DOCUMENT_AUDIT = "PRODUIT";

    /** Les champs d'une fiche produit qui comptent pour le journal d'audit. */
    private static String decrire(Produit p) {
        return p.getCode() + " " + p.getNom()
                + (p.getFormeDosage() == null ? "" : ", " + p.getFormeDosage())
                + ", " + p.getUnitesParBoite() + " " + p.getUniteBase() + "/boîte"
                + ", seuil min " + p.getSeuilMin()
                + ", prix d'achat " + (p.getPrixAchat() == null ? "–" : p.getPrixAchat().toPlainString())
                + ", prix d'usage " + (p.getPrixUsage() == null ? "–" : p.getPrixUsage().toPlainString())
                + (p.isActif() ? "" : ", désactivé");
    }

    @Transactional(readOnly = true)
    public PageResponse<ProduitResponse> rechercher(String q, Long categorieId, Boolean actif, int page, int size) {
        String texte = q == null ? "" : q.trim();
        String cle = texte.isEmpty() ? "" : cleRecherche(texte);
        var resultat = produits.rechercher(texte, cle, categorieId, actif, PageResponse.pageable(page, size, Sort.unsorted()));
        return PageResponse.of(resultat.map(ProduitResponse::of));
    }

    @Transactional(readOnly = true)
    public ProduitResponse obtenir(long id) {
        return ProduitResponse.of(trouver(id));
    }

    @Transactional(readOnly = true)
    public String codeSuivant() {
        Integer max = produits.maxNumeroCodeAuto();
        return "P%05d".formatted(max == null ? 1 : max + 1);
    }

    @Transactional
    public ProduitResponse creer(ProduitRequest req) {
        String code = normaliserCode(req.code());
        if (produits.existsByCode(code)) {
            throw codeExiste();
        }
        Produit p = new Produit(code);
        appliquer(p, req);
        Set<String> dejaVus = new LinkedHashSet<>();
        if (req.codesFabricant() != null) {
            for (String brut : req.codesFabricant()) {
                CleFabricant cle = normaliserCodeFabricant(brut);
                if (dejaVus.add(cle.code())) {
                    verifierCodeLibre(cle.code());
                    p.ajouterCode(cle.code(), cle.type());
                }
            }
        }
        Produit cree = produits.save(p);
        audit.journaliserUtilisateurCourant("CREATION_PRODUIT", DOCUMENT_AUDIT, cree.getId(), cree.getCode(),
                decrire(cree));
        return ProduitResponse.of(cree);
    }

    @Transactional
    public ProduitResponse modifier(long id, ProduitRequest req) {
        Produit p = trouver(id);
        String avant = decrire(p);
        String code = normaliserCode(req.code());
        if (produits.existsByCodeAndIdNot(code, id)) {
            throw codeExiste();
        }
        p.setCode(code);
        appliquer(p, req);
        if (req.actif() != null) {
            p.setActif(req.actif());
        }
        String apres = decrire(p);
        if (!apres.equals(avant)) {
            audit.journaliserUtilisateurCourant("MODIFICATION_PRODUIT", DOCUMENT_AUDIT, id, p.getCode(),
                    "Avant : " + avant + "\nAprès : " + apres);
        }
        return ProduitResponse.of(p);
    }

    @Transactional
    public CodeFabricantResponse ajouterCodeFabricant(long produitId, String brut) {
        Produit p = trouver(produitId);
        CleFabricant cle = normaliserCodeFabricant(brut);
        verifierCodeLibre(cle.code());
        CodeFabricant c = p.ajouterCode(cle.code(), cle.type());
        produits.flush();
        return CodeFabricantResponse.of(c);
    }

    @Transactional
    public void supprimerCodeFabricant(long produitId, long codeId) {
        Produit p = trouver(produitId);
        boolean retire = p.getCodesFabricant().removeIf(c -> c.getId() == codeId);
        if (!retire) {
            throw new NotFoundException("CODE_FABRICANT_INTROUVABLE", "Code fabricant introuvable");
        }
    }

    /** Transforme un code scanné en clé fabricant stockable (GTIN-14, clé HIBC ou code brut). */
    public static CleFabricant normaliserCodeFabricant(String brut) {
        DecodedBarcode d = BarcodeDecoder.decode(brut);
        if (d.type() == BarcodeType.INTERNE) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "CODE_INTERNE_NON_AUTORISE",
                    "Une étiquette de la clinique ne peut pas servir de code fabricant");
        }
        if (d.type() == BarcodeType.INVALIDE || d.type() == BarcodeType.HIBC_SECONDAIRE || d.cleProduit() == null) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "CODE_FABRICANT_INVALIDE",
                    "Ce code-barres n'identifie pas un produit");
        }
        return new CleFabricant(d.cleProduit(), d.typeCle());
    }

    private static String cleRecherche(String texte) {
        DecodedBarcode d = BarcodeDecoder.decode(texte);
        return d.cleProduit() == null ? texte : d.cleProduit();
    }

    private void appliquer(Produit p, ProduitRequest req) {
        Categorie categorie = categories.findById(req.categorieId())
                .orElseThrow(() -> new NotFoundException("CATEGORIE_INTROUVABLE", "Catégorie introuvable"));
        p.modifier(req.nom().trim(), categorie, vide(req.formeDosage()), req.uniteBase().trim(),
                req.unitesParBoite(), req.seuilMin(), req.prixAchat(), req.prixUsage());
    }

    private void verifierCodeLibre(String code) {
        if (codes.existsByCode(code)) {
            throw new BusinessException(HttpStatus.CONFLICT, "CODE_FABRICANT_EXISTE",
                    "Ce code-barres est déjà lié à un produit");
        }
    }

    private Produit trouver(long id) {
        return produits.findWithDetailsById(id)
                .orElseThrow(() -> new NotFoundException("PRODUIT_INTROUVABLE", "Produit introuvable"));
    }

    static String normaliserCode(String code) {
        return code.trim().toUpperCase(Locale.ROOT);
    }

    private static String vide(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private static BusinessException codeExiste() {
        return new BusinessException(HttpStatus.CONFLICT, "PRODUIT_CODE_EXISTE", "Un produit porte déjà ce code");
    }
}
