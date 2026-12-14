package com.clinique.pharmacie.stock;

/** Nature d'un mouvement de stock. */
public enum MouvementType {
    STOCK_INITIAL,
    RECEPTION,
    ENVOI,
    RETOUR_SERVICE,
    RETOUR_FOURNISSEUR,
    AJUSTEMENT_INVENTAIRE,
    DESTRUCTION,
    /** En transit → pharmacie satellite, à la confirmation de la réception. */
    RECEPTION_ENVOI,
    /** En transit → pharmacie centrale : écart réglé par « Retour au stock central ». */
    RETOUR_TRANSIT,
    /** En transit → sortie : écart réglé par « Déclarer une perte ». */
    PERTE_TRANSIT,
    /** Pharmacie satellite → sortie : remise à un médecin, un(e) infirmier(e), une sage-femme ou un patient. */
    SORTIE
}
