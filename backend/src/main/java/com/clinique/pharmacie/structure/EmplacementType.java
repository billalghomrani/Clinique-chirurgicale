package com.clinique.pharmacie.structure;

/**
 * CENTRAL : la pharmacie centrale (unique). SATELLITE : la pharmacie d'une unité.
 * TRANSIT : la marchandise envoyée à une pharmacie satellite et pas encore réceptionnée (unique).
 */
public enum EmplacementType {
    CENTRAL,
    SATELLITE,
    TRANSIT,
    /** Produits isolés par la pharmacie centrale (retour douteux, rappel) : ni envoyés ni remis (unique). */
    QUARANTAINE
}
