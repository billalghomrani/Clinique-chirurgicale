package com.clinique.pharmacie.code;

import java.util.Optional;
import java.util.regex.Pattern;

/** GTIN (EAN-8, UPC-A, EAN-13, GTIN-14) : clé de contrôle et normalisation sur 14 chiffres. */
public final class Gtin {

    private static final Pattern LONGUEURS = Pattern.compile("\\d{8}|\\d{12}|\\d{13}|\\d{14}");

    private Gtin() {
    }

    /** GTIN-14 si {@code chiffres} est un GTIN valide de 8, 12, 13 ou 14 chiffres. */
    public static Optional<String> normaliser(String chiffres) {
        if (!estFormatGtin(chiffres) || !cleValide(chiffres)) {
            return Optional.empty();
        }
        return Optional.of("0".repeat(14 - chiffres.length()) + chiffres);
    }

    static boolean estFormatGtin(String s) {
        return s != null && LONGUEURS.matcher(s).matches();
    }

    /** Clé modulo 10 (poids 3 puis 1 en partant de la droite, clé exclue). */
    static boolean cleValide(String chiffres) {
        int n = chiffres.length();
        int somme = 0;
        int poids = 3;
        for (int i = n - 2; i >= 0; i--) {
            somme += (chiffres.charAt(i) - '0') * poids;
            poids = poids == 3 ? 1 : 3;
        }
        return (10 - somme % 10) % 10 == chiffres.charAt(n - 1) - '0';
    }
}
