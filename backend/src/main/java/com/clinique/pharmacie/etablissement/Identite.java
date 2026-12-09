package com.clinique.pharmacie.etablissement;

/** Ce qui s'imprime en tête des documents A4 ; {@code logoPng} est le logo envoyé, ou celui par défaut. */
public record Identite(String nomFr, String nomAr, String nomCourt, String activite, String adresse,
        String telephones, String email, String registreCommerce, String nif, String nis, String article,
        String rib, byte[] logoPng) {
}
