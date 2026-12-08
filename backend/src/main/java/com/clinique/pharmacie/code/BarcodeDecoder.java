package com.clinique.pharmacie.code;

import java.util.Set;
import java.util.regex.Pattern;

/**
 * Point d'entrée unique du décodage : étiquette interne, GS1, HIBC ou code simple.
 * Fonction pure, sans base de données.
 */
public final class BarcodeDecoder {

    /** Préfixe des étiquettes imprimées par la clinique : « L » + identifiant du lot sur 8 chiffres. */
    public static final Pattern INTERNE = Pattern.compile("^L(\\d{8})$");

    private static final Set<String> IDENTIFIANTS_GS1 = Set.of("]C1", "]d2", "]e0", "]Q3", "]J1");

    private BarcodeDecoder() {
    }

    public static DecodedBarcode decode(String brut) {
        String valeur = brut == null ? "" : brut.replace("\r", "").replace("\n", "").strip();
        if (valeur.isEmpty()) {
            return DecodedBarcode.invalide(valeur);
        }
        String identifiant = null;
        String s = valeur;
        if (s.length() >= 3 && s.charAt(0) == ']') {
            identifiant = s.substring(0, 3);
            s = s.substring(3);
        }
        if (s.isEmpty()) {
            return DecodedBarcode.invalide(valeur);
        }

        var interne = INTERNE.matcher(s);
        if (interne.matches()) {
            return DecodedBarcode.interne(Long.parseLong(interne.group(1)), valeur);
        }
        boolean identifiantGs1 = identifiant != null && IDENTIFIANTS_GS1.contains(identifiant);
        if (identifiantGs1 || Gs1Parser.formeParentheses(s) || Gs1Parser.ressembleGs1(s)) {
            return Gs1Parser.parse(s, valeur);
        }
        if (s.charAt(0) == '+') {
            return HibcParser.parse(s, valeur);
        }
        if (Gtin.estFormatGtin(s)) {
            return Gtin.normaliser(s)
                    .map(gtin -> DecodedBarcode.simple(gtin, CodeFabricantType.GTIN, valeur))
                    .orElseGet(() -> DecodedBarcode.invalide(valeur));
        }
        return DecodedBarcode.simple(s, CodeFabricantType.AUTRE, valeur);
    }
}
