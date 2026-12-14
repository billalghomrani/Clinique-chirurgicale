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
    SORTIE,
    /** Pharmacie satellite → en transit : retour vers la centrale, en attente de décision. */
    RETOUR_PHARMACIE,
    /** En transit → pharmacie centrale : retour accepté. */
    RETOUR_ACCEPTE,
    /** En transit → pharmacie satellite : retour refusé, rendu à la pharmacie. */
    RETOUR_REFUSE,
    /** Pharmacie centrale ou en transit → quarantaine. */
    ISOLEMENT,
    /** Quarantaine → pharmacie centrale. */
    LIBERATION
}
