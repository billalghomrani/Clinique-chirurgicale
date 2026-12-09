package com.clinique.pharmacie.document;

import java.awt.Color;

/** Couleurs des documents A4, tirées du logo (mêmes valeurs que le thème de l'interface). */
public final class CouleursPdf {

    /** Bleu principal : nom de l'établissement. */
    public static final Color BLEU = new Color(0x0A6AA6);
    /** Bleu marine : filet sous l'en-tête, en-tête de tableau. */
    public static final Color MARINE = new Color(0x0C3B5E);
    /** Texte principal. */
    public static final Color TEXTE = new Color(0x14283B);
    /** Texte secondaire : forme et dosage, pied de page. */
    public static final Color TEXTE_DISCRET = new Color(0x51667A);
    /** Fond des encadrés (informations légales, titre, totaux). */
    public static final Color FOND = new Color(0xE9F0F5);
    /** Bordures du tableau et des encadrés. */
    public static final Color BORDURE = new Color(0xC2CFDA);
    /** Filigrane « APERÇU ». */
    public static final Color FILIGRANE = new Color(0xDCE3EA);

    private CouleursPdf() {
    }
}
