package com.clinique.pharmacie.document;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.junit.jupiter.api.Test;

class TexteArabeTest {

    static final String NOM_ARABE = "المؤسسة الاستشفائية وردة الرمال";

    @Test
    void lettresLieesEtInversees() {
        // Deux « ب » : forme finale puis forme initiale, dans l'ordre où on les dessine (de gauche à droite).
        assertThat(TexteArabe.visuel("بب")).isEqualTo("ﺐﺑ");
    }

    @Test
    void nomEntierMisEnForme() {
        String visuel = TexteArabe.visuel(NOM_ARABE);
        assertThat(visuel.codePoints().filter(cp -> cp >= 0x0621 && cp <= 0x064A)).isEmpty();
        assertThat(visuel).isNotBlank();
    }

    @Test
    void texteMixte() {
        String visuel = TexteArabe.visuel("Bloc 1 جراحة");
        assertThat(visuel).contains("Bloc 1");
        assertThat(visuel.charAt(0)).isBetween('ﹰ', '﻿');
    }

    @Test
    void videOuNul() {
        assertThat(TexteArabe.visuel(null)).isEmpty();
        assertThat(TexteArabe.visuel("  ")).isEmpty();
    }

    @Test
    void detecteLArabe() {
        assertThat(TexteArabe.contientArabe("Compresse")).isFalse();
        assertThat(TexteArabe.contientArabe("Pharma الشفاء")).isTrue();
        assertThat(TexteArabe.contientArabe(null)).isFalse();
    }

    @Test
    void policeSaitEcrireLeNom() throws Exception {
        try (PDDocument doc = new PDDocument()) {
            var police = PolicesPdf.arabe(doc);
            assertThatCode(() -> police.encode(TexteArabe.visuel(NOM_ARABE))).doesNotThrowAnyException();
        }
    }
}
