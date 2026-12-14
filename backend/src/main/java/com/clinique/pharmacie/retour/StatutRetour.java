package com.clinique.pharmacie.retour;

public enum StatutRetour {
    /** Envoyé par la pharmacie satellite, les produits sont en transit et attendent la décision de la centrale. */
    ENVOYE,
    /** Chaque ligne a reçu une décision. */
    TRAITE
}
