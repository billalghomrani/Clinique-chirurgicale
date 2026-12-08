package com.clinique.pharmacie.code;

/** Type de la clé produit tirée d'un code fabricant. */
public enum CodeFabricantType {
    /** GTIN normalisé sur 14 chiffres (EAN-8/13, UPC, GTIN-14). */
    GTIN,
    /** Code HIBC primaire : LIC + référence + unité, sans « + » ni caractère de contrôle. */
    HIBC,
    /** Tout autre code, conservé tel quel. */
    AUTRE
}
