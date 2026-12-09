package com.clinique.pharmacie.achat;

/**
 * Cycle d'un bon de demande : Brouillon → Envoyé → Reçu partiellement → Reçu ;
 * Annulé (avant toute réception) ; Clôturé (le reste ne viendra pas).
 */
public enum StatutBon {
    BROUILLON,
    ENVOYE,
    RECU_PARTIEL,
    RECU,
    CLOTURE,
    ANNULE
}
