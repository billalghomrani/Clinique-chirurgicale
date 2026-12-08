package com.clinique.pharmacie.code;

import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.YearMonth;

/**
 * Lecture des codes HIBC (Health Industry Bar Code) : « + » LIC(4) référence unité [/ secondaire]
 * caractère de contrôle modulo 43. Un code secondaire seul se termine par un caractère de lien
 * puis le caractère de contrôle.
 */
final class HibcParser {

    private static final String CODE39 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%";

    private HibcParser() {
    }

    private record Secondaire(String lot, LocalDate peremption, String serie, boolean complet) {
        static final Secondaire INCOMPLET = new Secondaire(null, null, null, false);
    }

    static DecodedBarcode parse(String s, String brut) {
        if (s.length() < 3 || !controleValide(s)) {
            return DecodedBarcode.invalide(brut);
        }
        String corps = s.substring(1, s.length() - 1);
        char premier = corps.charAt(0);
        if (premier == '$' || Character.isDigit(premier)) {
            if (corps.length() < 2) {
                return DecodedBarcode.invalide(brut);
            }
            Secondaire sec = secondaire(corps.substring(0, corps.length() - 1));
            return new DecodedBarcode(BarcodeType.HIBC_SECONDAIRE, null, null, sec.lot(), sec.peremption(),
                    sec.serie(), null, sec.complet(), brut);
        }
        int barre = corps.indexOf('/');
        String primaire = barre < 0 ? corps : corps.substring(0, barre);
        if (primaire.length() < 6 || !Character.isLetter(primaire.charAt(0))
                || !Character.isDigit(primaire.charAt(primaire.length() - 1))) {
            return DecodedBarcode.invalide(brut);
        }
        Secondaire sec = barre < 0 ? new Secondaire(null, null, null, true) : secondaire(corps.substring(barre + 1));
        return new DecodedBarcode(BarcodeType.HIBC, primaire, CodeFabricantType.HIBC, sec.lot(), sec.peremption(),
                sec.serie(), null, sec.complet(), brut);
    }

    private static boolean controleValide(String s) {
        int somme = 0;
        for (int i = 0; i < s.length(); i++) {
            int v = CODE39.indexOf(s.charAt(i));
            if (v < 0) {
                return false;
            }
            if (i < s.length() - 1) {
                somme += v;
            }
        }
        return CODE39.charAt(somme % 43) == s.charAt(s.length() - 1);
    }

    private static Secondaire secondaire(String sec) {
        try {
            if (sec.startsWith("$$+") || sec.startsWith("$$8") || sec.startsWith("$$9")) {
                return Secondaire.INCOMPLET;
            }
            if (sec.startsWith("$$")) {
                return avecFormat(sec.substring(2));
            }
            if (sec.startsWith("$+")) {
                return new Secondaire(null, null, vide(sec.substring(2)), true);
            }
            if (sec.startsWith("$")) {
                return new Secondaire(lot(sec.substring(1)), null, null, true);
            }
            if (sec.length() >= 5 && sec.substring(0, 5).chars().allMatch(Character::isDigit)) {
                return new Secondaire(lot(sec.substring(5)), julien(sec.substring(0, 5)), null, true);
            }
            return Secondaire.INCOMPLET;
        } catch (DateTimeException | IndexOutOfBoundsException | NumberFormatException e) {
            return Secondaire.INCOMPLET;
        }
    }

    /** Après « $$ » : indicateur de format de date puis lot. */
    private static Secondaire avecFormat(String s) {
        char f = s.charAt(0);
        return switch (f) {
            case '0', '1' -> new Secondaire(lot(s.substring(4)),
                    YearMonth.of(2000 + num(s, 2, 4), num(s, 0, 2)).atEndOfMonth(), null, true);
            case '2' -> new Secondaire(lot(s.substring(7)),
                    LocalDate.of(2000 + num(s, 5, 7), num(s, 1, 3), num(s, 3, 5)), null, true);
            case '3' -> new Secondaire(lot(s.substring(7)),
                    LocalDate.of(2000 + num(s, 1, 3), num(s, 3, 5), num(s, 5, 7)), null, true);
            case '4' -> new Secondaire(lot(s.substring(9)),
                    LocalDate.of(2000 + num(s, 1, 3), num(s, 3, 5), num(s, 5, 7)), null, true);
            case '5' -> new Secondaire(lot(s.substring(6)), julien(s.substring(1, 6)), null, true);
            case '6' -> new Secondaire(lot(s.substring(8)), julien(s.substring(1, 6)), null, true);
            case '7' -> new Secondaire(lot(s.substring(1)), null, null, true);
            default -> Secondaire.INCOMPLET;
        };
    }

    private static LocalDate julien(String aajjj) {
        return LocalDate.ofYearDay(2000 + Integer.parseInt(aajjj.substring(0, 2)), Integer.parseInt(aajjj.substring(2, 5)));
    }

    private static int num(String s, int debut, int fin) {
        String v = s.substring(debut, fin);
        if (!v.chars().allMatch(Character::isDigit)) {
            throw new NumberFormatException(v);
        }
        return Integer.parseInt(v);
    }

    /** Le lot s'arrête au prochain « / » (données supplémentaires). */
    private static String lot(String s) {
        int barre = s.indexOf('/');
        return vide(barre < 0 ? s : s.substring(0, barre));
    }

    private static String vide(String s) {
        return s == null || s.isEmpty() ? null : s;
    }
}
