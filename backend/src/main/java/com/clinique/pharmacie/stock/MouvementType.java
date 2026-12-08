package com.clinique.pharmacie.stock;

/** Nature d'un mouvement de stock. */
public enum MouvementType {
    STOCK_INITIAL,
    RECEPTION,
    ENVOI,
    RETOUR_SERVICE,
    RETOUR_FOURNISSEUR,
    AJUSTEMENT_INVENTAIRE,
    DESTRUCTION
}
