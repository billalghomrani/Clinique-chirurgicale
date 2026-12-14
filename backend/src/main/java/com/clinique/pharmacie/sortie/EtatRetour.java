package com.clinique.pharmacie.sortie;

/** État d'un produit rendu par le service : seul un produit intact rentre dans le stock (§9). */
public enum EtatRetour {
    INTACT,
    OUVERT,
    ENDOMMAGE
}
