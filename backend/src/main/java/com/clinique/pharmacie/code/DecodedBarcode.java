package com.clinique.pharmacie.code;

import java.time.LocalDate;

/**
 * Résultat du décodage d'un code-barres.
 *
 * @param cleProduit   clé identifiant le produit chez le fabricant (null si absente)
 * @param complet      false si une partie du code n'a pas pu être interprétée
 * @param valeurBrute  texte lu, nettoyé des espaces et retours à la ligne
 */
public record DecodedBarcode(BarcodeType type, String cleProduit, CodeFabricantType typeCle, String numeroLot,
        LocalDate datePeremption, String numeroSerie, Long lotIdInterne, boolean complet, String valeurBrute) {

    static DecodedBarcode invalide(String brut) {
        return new DecodedBarcode(BarcodeType.INVALIDE, null, null, null, null, null, null, false, brut);
    }

    static DecodedBarcode interne(long lotId, String brut) {
        return new DecodedBarcode(BarcodeType.INTERNE, null, null, null, null, null, lotId, true, brut);
    }

    static DecodedBarcode simple(String cle, CodeFabricantType typeCle, String brut) {
        return new DecodedBarcode(BarcodeType.SIMPLE, cle, typeCle, null, null, null, null, true, brut);
    }
}
