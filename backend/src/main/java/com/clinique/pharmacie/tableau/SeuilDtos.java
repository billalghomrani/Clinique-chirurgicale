package com.clinique.pharmacie.tableau;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;

public final class SeuilDtos {

    private SeuilDtos() {
    }

    public enum EtatSeuil {
        RUPTURE, FAIBLE, OK, SANS_SEUIL
    }

    /**
     * Seuils d'un produit dans une pharmacie. {@code personnalise} : un seuil propre à cette pharmacie est enregistré ;
     * sinon la centrale reprend le seuil du produit ({@code seuilProduit}) et une pharmacie satellite n'en a pas.
     */
    public record SeuilResponse(long produitId, String produitCode, String produitNom, String categorie,
            String uniteBase, int unitesParBoite, long emplacementId, int seuilMin, Integer seuilMax,
            boolean personnalise, int seuilProduit, long disponible, long consommation30j, long quantiteSuggeree,
            EtatSeuil etat) {
    }

    public record SeuilRequest(@Min(0) @Max(10_000_000) int seuilMin, @Min(1) @Max(10_000_000) Integer seuilMax) {
    }
}
