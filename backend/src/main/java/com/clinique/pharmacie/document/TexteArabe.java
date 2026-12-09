package com.clinique.pharmacie.document;

import com.ibm.icu.text.ArabicShaping;
import com.ibm.icu.text.ArabicShapingException;
import com.ibm.icu.text.Bidi;

/**
 * Prépare un texte arabe pour PDFBox, qui écrit les caractères tels quels, de gauche à droite :
 * les lettres prennent leur forme liée (formes de présentation Unicode) puis la ligne est remise
 * dans l'ordre d'affichage d'un paragraphe de droite à gauche.
 */
public final class TexteArabe {

    private static final ArabicShaping MISE_EN_FORME = new ArabicShaping(
            ArabicShaping.LETTERS_SHAPE | ArabicShaping.TEXT_DIRECTION_LOGICAL | ArabicShaping.LENGTH_GROW_SHRINK);

    private TexteArabe() {
    }

    /** Vrai si le texte contient au moins une lettre du bloc arabe (U+0600–U+06FF). */
    public static boolean contientArabe(String s) {
        return s != null && s.codePoints().anyMatch(cp -> cp >= 0x0600 && cp <= 0x06FF);
    }

    /** Texte dans l'ordre où il se dessine de gauche à droite ; vide si {@code logique} est vide ou nul. */
    public static String visuel(String logique) {
        if (logique == null || logique.isBlank()) {
            return "";
        }
        String lie;
        try {
            lie = MISE_EN_FORME.shape(logique.strip());
        } catch (ArabicShapingException e) {
            throw new IllegalArgumentException("Texte arabe impossible à mettre en forme", e);
        }
        Bidi bidi = new Bidi();
        bidi.setPara(lie, Bidi.RTL, null);
        return bidi.writeReordered(Bidi.DO_MIRRORING);
    }
}
