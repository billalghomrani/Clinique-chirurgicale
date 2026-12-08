package com.clinique.pharmacie.code;

/** Nature d'un code-barres lu par le lecteur. */
public enum BarcodeType {
    /** Étiquette imprimée par la clinique (identifie un lot). */
    INTERNE,
    /** Code GS1 (GS1-128, GS1 DataMatrix) : produit + lot + péremption possibles. */
    GS1,
    /** Code HIBC (dispositifs médicaux) primaire, éventuellement avec données secondaires. */
    HIBC,
    /** Code HIBC secondaire seul : lot/péremption sans le produit. */
    HIBC_SECONDAIRE,
    /** Code simple (EAN, code fournisseur…) : identifie seulement le produit. */
    SIMPLE,
    /** Code illisible (caractère de contrôle faux). */
    INVALIDE
}
