package com.clinique.pharmacie.quarantaine;

public enum TypeOperation {
    /** Mise en quarantaine (depuis la centrale ou un retour en transit). */
    ISOLEMENT,
    /** Retour de la quarantaine vers le stock disponible de la centrale. */
    LIBERATION,
    /** Sortie définitive du stock (périmé, endommagé, rappelé). */
    DESTRUCTION
}
