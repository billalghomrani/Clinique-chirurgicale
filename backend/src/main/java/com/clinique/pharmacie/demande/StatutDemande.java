package com.clinique.pharmacie.demande;

/** Cycle d'une demande d'une pharmacie satellite (conception §7). */
public enum StatutDemande {
    BROUILLON,
    ENVOYEE,
    VALIDEE,
    EXPEDIEE,
    RECUE,
    /** Reçue avec au moins une ligne manquante ou endommagée, pas encore traitée par le pharmacien. */
    RECUE_ECART,
    /** Tous les écarts de la réception ont été traités. */
    CLOTUREE,
    REFUSEE,
    ANNULEE
}
