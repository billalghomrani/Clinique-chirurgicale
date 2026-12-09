package com.clinique.pharmacie.utilisateur;

/** Rôles de l'application (voir la conception, §5.11). */
public enum Role {
    ADMIN,
    PHARMACIEN,
    PREPARATEUR,
    CONSULTATION,
    /** Pharmacie d'une unité : ne voit que sa pharmacie, ses demandes et ses réceptions. */
    SATELLITE
}
