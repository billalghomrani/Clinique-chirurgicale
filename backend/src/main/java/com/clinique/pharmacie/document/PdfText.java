package com.clinique.pharmacie.document;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.List;

import org.apache.pdfbox.pdmodel.font.PDFont;

/** Mise en forme de texte pour les polices standard du PDF (jeu WinAnsi : pas d'arabe ni de symboles rares). */
public final class PdfText {

    public static final String POINTS = "…";

    private PdfText() {
    }

    /** Remplace par « ? » chaque caractère que la police ne sait pas écrire. */
    public static String sanitize(String s, PDFont font) {
        StringBuilder sb = new StringBuilder(s.length());
        s.codePoints().forEach(cp -> {
            String c = new String(Character.toChars(cp));
            try {
                font.encode(c);
                sb.append(c);
            } catch (IllegalArgumentException | IOException e) {
                sb.append('?');
            }
        });
        return sb.toString();
    }

    public static float largeur(String s, PDFont font, float taille) {
        try {
            return font.getStringWidth(s) / 1000 * taille;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /**
     * Découpe {@code texte} (déjà nettoyé) en au plus {@code max} lignes de largeur {@code largeurMax} points.
     * Ce qui ne tient pas est remplacé par « … » en fin de dernière ligne.
     */
    public static List<String> lignes(String texte, PDFont font, float taille, float largeurMax, int max) {
        List<String> lignes = new ArrayList<>();
        String reste = texte.strip().replaceAll("\\s+", " ");
        while (!reste.isEmpty() && lignes.size() < max) {
            int coupe = coupure(reste, font, taille, largeurMax);
            lignes.add(reste.substring(0, coupe).strip());
            reste = reste.substring(coupe).strip();
        }
        if (!reste.isEmpty()) {
            String derniere = lignes.remove(lignes.size() - 1);
            while (!derniere.isEmpty() && largeur(derniere + POINTS, font, taille) > largeurMax) {
                derniere = derniere.substring(0, derniere.length() - 1).stripTrailing();
            }
            lignes.add(derniere + POINTS);
        }
        return lignes;
    }

    /** Position de coupure : après le dernier mot qui tient, sinon au dernier caractère qui tient. */
    private static int coupure(String s, PDFont font, float taille, float largeurMax) {
        if (largeur(s, font, taille) <= largeurMax) {
            return s.length();
        }
        int dernierEspace = -1;
        for (int i = 1; i <= s.length(); i++) {
            if (largeur(s.substring(0, i), font, taille) > largeurMax) {
                return dernierEspace > 0 ? dernierEspace : Math.max(i - 1, 1);
            }
            if (i < s.length() && s.charAt(i) == ' ') {
                dernierEspace = i;
            }
        }
        return s.length();
    }
}
