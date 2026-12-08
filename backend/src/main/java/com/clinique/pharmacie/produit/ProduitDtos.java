package com.clinique.pharmacie.produit;

import java.math.BigDecimal;
import java.util.List;

import com.clinique.pharmacie.code.CodeFabricantType;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Objets échangés par l'API des produits. */
public final class ProduitDtos {

    private ProduitDtos() {
    }

    public record ProduitRequest(
            @NotNull @Pattern(regexp = "^\\s*[A-Za-z0-9._-]{1,40}\\s*$",
                    message = "1 à 40 caractères : lettres, chiffres, point, tiret, souligné") String code,
            @NotBlank @Size(max = 200) String nom,
            @NotNull Long categorieId,
            @Size(max = 100) String formeDosage,
            @NotBlank @Size(max = 30) String uniteBase,
            @NotNull @Min(1) Integer unitesParBoite,
            @NotNull @Min(0) Integer seuilMin,
            @NotNull @DecimalMin("0") @Digits(integer = 10, fraction = 2) BigDecimal prixAchat,
            @NotNull @DecimalMin("0") @Digits(integer = 10, fraction = 2) BigDecimal prixUsage,
            List<String> codesFabricant,
            Boolean actif) {
    }

    public record CodeRequest(@NotBlank @Size(max = 200) String code) {
    }

    public record CodeFabricantResponse(long id, String code, CodeFabricantType type) {
        static CodeFabricantResponse of(CodeFabricant c) {
            return new CodeFabricantResponse(c.getId(), c.getCode(), c.getType());
        }
    }

    public record ProduitResponse(long id, String code, String nom, long categorieId, String categorieNom,
            String formeDosage, String uniteBase, int unitesParBoite, int seuilMin, BigDecimal prixAchat,
            BigDecimal prixUsage, boolean actif, List<CodeFabricantResponse> codesFabricant) {
        static ProduitResponse of(Produit p) {
            return new ProduitResponse(p.getId(), p.getCode(), p.getNom(), p.getCategorie().getId(),
                    p.getCategorie().getNom(), p.getFormeDosage(), p.getUniteBase(), p.getUnitesParBoite(),
                    p.getSeuilMin(), p.getPrixAchat(), p.getPrixUsage(), p.isActif(),
                    p.getCodesFabricant().stream().map(CodeFabricantResponse::of).toList());
        }
    }

    /** Résumé d'un produit, utilisé par le décodage, les réceptions et l'interface. */
    public record ProduitResume(long id, String code, String nom, String uniteBase, int unitesParBoite,
            BigDecimal prixAchat) {
        public static ProduitResume of(Produit p) {
            return new ProduitResume(p.getId(), p.getCode(), p.getNom(), p.getUniteBase(), p.getUnitesParBoite(),
                    p.getPrixAchat());
        }
    }

    public record CodeSuivantResponse(String code) {
    }
}
