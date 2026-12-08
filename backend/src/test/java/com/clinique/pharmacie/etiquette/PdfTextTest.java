package com.clinique.pharmacie.etiquette;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;

import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.junit.jupiter.api.Test;

class PdfTextTest {

    final PDFont helvetica = new PDType1Font(Standard14Fonts.FontName.HELVETICA);

    @Test
    void sanitize() {
        assertThat(PdfText.sanitize("é à ç µ", helvetica)).isEqualTo("é à ç µ");
        assertThat(PdfText.sanitize("≤", helvetica)).isEqualTo("?");
        assertThat(PdfText.sanitize("Gaze شاش", helvetica)).isEqualTo("Gaze ???");
    }

    @Test
    void lignesCoupeesAvecPointsDeSuspension() throws Exception {
        List<String> lignes = PdfText.lignes("Compresse stérile non tissée 10 x 10 cm 4 plis boîte de 100",
                helvetica, 7, 60, 2);
        assertThat(lignes).hasSize(2);
        assertThat(lignes.get(1)).endsWith("…");
        for (String l : lignes) {
            assertThat(helvetica.getStringWidth(l) / 1000 * 7).isLessThanOrEqualTo(60f);
        }
    }

    @Test
    void motTropLongCoupe() throws Exception {
        List<String> lignes = PdfText.lignes("Polyvinylpyrrolidoneiodéeextralongue", helvetica, 7, 40, 2);
        assertThat(lignes).isNotEmpty().hasSizeLessThanOrEqualTo(2);
        for (String l : lignes) {
            assertThat(helvetica.getStringWidth(l) / 1000 * 7).isLessThanOrEqualTo(40f);
        }
    }

    @Test
    void texteCourtSurUneLigne() throws Exception {
        assertThat(PdfText.lignes("Compresse", helvetica, 7, 100, 2)).containsExactly("Compresse");
    }
}
