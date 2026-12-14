package com.clinique.pharmacie.retour;

/** Ce que la pharmacie centrale fait d'un produit rendu par une pharmacie satellite (cahier des charges §9). */
public enum DecisionRetour {
    /** Intact et utilisable : rejoint le stock disponible de la centrale. */
    ACCEPTE,
    /** Douteux : isolé en quarantaine, ni envoyé ni remis tant qu'il n'est pas libéré. */
    QUARANTAINE,
    /** Inutilisable : sort du stock (destruction). */
    DETRUIT,
    /** Pas repris : rendu à la pharmacie satellite. */
    REFUSE
}
