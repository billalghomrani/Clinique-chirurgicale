package com.clinique.pharmacie.code;

import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Lecture des codes GS1 (chaîne d'éléments avec séparateur GS, ou forme lisible « (AI)valeur »).
 * AI retenus : 01 (GTIN), 10 (lot), 17 (péremption AAMMJJ), 21 (série). Un AI inconnu arrête
 * la lecture : le résultat est alors marqué incomplet.
 */
final class Gs1Parser {

    static final char GS = '\u001D';

    private static final Map<String, Integer> FIXES = Map.of(
            "00", 18, "01", 14, "02", 14, "11", 6, "12", 6, "13", 6, "15", 6, "16", 6, "17", 6);
    private static final Map<String, Integer> VARIABLES = Map.of(
            "10", 20, "21", 20, "22", 20, "30", 8, "37", 8, "240", 30, "241", 30, "250", 30);
    private static final Pattern PARENTHESES = Pattern.compile("\\((\\d{2,4})\\)([^(]*)");

    private Gs1Parser() {
    }

    static boolean formeParentheses(String s) {
        return s.matches("^\\(\\d{2,4}\\).*");
    }

    /** Sans identifiant de symbologie : « 01 » + GTIN-14 valide suivi d'autres données. */
    static boolean ressembleGs1(String s) {
        return s.length() > 16 && s.startsWith("01") && s.substring(0, 16).chars().allMatch(Character::isDigit)
                && Gtin.cleValide(s.substring(2, 16));
    }

    static DecodedBarcode parse(String s, String brut) {
        Map<String, String> elements = new LinkedHashMap<>();
        boolean complet = formeParentheses(s) ? lireParentheses(s, elements) : lireChaine(s, elements);

        String gtin = elements.get("01");
        if (gtin != null && (gtin.length() != 14 || !gtin.chars().allMatch(Character::isDigit) || !Gtin.cleValide(gtin))) {
            return DecodedBarcode.invalide(brut);
        }
        LocalDate peremption = null;
        if (elements.containsKey("17")) {
            peremption = dateAAMMJJ(elements.get("17"));
            if (peremption == null) {
                return DecodedBarcode.invalide(brut);
            }
        }
        return new DecodedBarcode(BarcodeType.GS1, gtin, gtin == null ? null : CodeFabricantType.GTIN,
                vide(elements.get("10")), peremption, vide(elements.get("21")), null, complet, brut);
    }

    private static boolean lireParentheses(String s, Map<String, String> elements) {
        Matcher m = PARENTHESES.matcher(s);
        int fin = 0;
        while (m.find()) {
            if (m.start() != fin) {
                return false;
            }
            elements.put(m.group(1), m.group(2));
            fin = m.end();
        }
        return fin == s.length();
    }

    private static boolean lireChaine(String s, Map<String, String> elements) {
        int pos = 0;
        while (pos < s.length()) {
            if (s.charAt(pos) == GS) {
                pos++;
                continue;
            }
            String ai = aiA(s, pos);
            if (ai == null) {
                return false;
            }
            int debut = pos + ai.length();
            Integer fixe = FIXES.get(ai);
            if (fixe != null) {
                if (debut + fixe > s.length()) {
                    return false;
                }
                elements.put(ai, s.substring(debut, debut + fixe));
                pos = debut + fixe;
            } else {
                int fin = s.indexOf(GS, debut);
                fin = fin < 0 ? s.length() : fin;
                String valeur = s.substring(debut, fin);
                if (valeur.length() > VARIABLES.get(ai)) {
                    return false;
                }
                elements.put(ai, valeur);
                pos = fin;
            }
        }
        return true;
    }

    private static String aiA(String s, int pos) {
        if (pos + 2 <= s.length()) {
            String deux = s.substring(pos, pos + 2);
            if (FIXES.containsKey(deux) || VARIABLES.containsKey(deux)) {
                return deux;
            }
        }
        if (pos + 3 <= s.length() && VARIABLES.containsKey(s.substring(pos, pos + 3))) {
            return s.substring(pos, pos + 3);
        }
        return null;
    }

    /** AAMMJJ ; JJ = 00 signifie le dernier jour du mois. Null si la date est impossible. */
    static LocalDate dateAAMMJJ(String v) {
        if (v == null || !v.matches("\\d{6}")) {
            return null;
        }
        try {
            int annee = 2000 + Integer.parseInt(v.substring(0, 2));
            int mois = Integer.parseInt(v.substring(2, 4));
            int jour = Integer.parseInt(v.substring(4, 6));
            return jour == 0 ? YearMonth.of(annee, mois).atEndOfMonth() : LocalDate.of(annee, mois, jour);
        } catch (DateTimeException e) {
            return null;
        }
    }

    private static String vide(String s) {
        return s == null || s.isEmpty() ? null : s;
    }
}
