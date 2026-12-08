package com.clinique.pharmacie.code;

import java.time.LocalDate;

import com.clinique.pharmacie.produit.ProduitDtos.ProduitResume;

/**
 * Code scanné, interprété et rapproché des données connues.
 *
 * @param produit produit reconnu (null si le code n'est rattaché à aucun produit)
 * @param lotId   lot déjà enregistré correspondant (null si nouveau ou inconnu)
 */
public record DecodageResponse(BarcodeType type, String valeurBrute, String cleProduit, ProduitResume produit,
        String numeroLot, LocalDate datePeremption, String numeroSerie, Long lotId, boolean complet) {
}
