package com.clinique.pharmacie.inventaire;

/** Cycle d'un inventaire : comptage, soumission au valideur, validation (régularisation du stock) ou annulation. */
public enum StatutInventaire {
    EN_COURS,
    SOUMIS,
    VALIDE,
    ANNULE
}
