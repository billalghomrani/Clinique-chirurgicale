package com.clinique.pharmacie.etiquette;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.awt.image.BufferedImage;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import com.clinique.pharmacie.support.Fixtures;
import com.clinique.pharmacie.support.IntegrationTest;
import com.clinique.pharmacie.support.TestUsers;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.BinaryBitmap;
import com.google.zxing.DecodeHintType;
import com.google.zxing.MultiFormatReader;
import com.google.zxing.Result;
import com.google.zxing.client.j2se.BufferedImageLuminanceSource;
import com.google.zxing.common.HybridBinarizer;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.rendering.ImageType;
import org.apache.pdfbox.rendering.PDFRenderer;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

@IntegrationTest
class EtiquetteServiceTest {

    @Autowired EtiquetteService service;
    @Autowired Fixtures f;
    @Autowired MockMvc mvc;
    @Autowired TestUsers users;

    long lotA;
    long lotB;

    @BeforeEach
    void donnees() {
        long p = f.produit("P00001", "Compresse stérile 10x10", 100, 0, "1.00");
        lotA = f.lot(p, "AB1", LocalDate.of(2027, 6, 30), "1.0000");
        lotB = f.lot(p, "CD2", LocalDate.of(2027, 9, 30), "1.0000");
    }

    private PDDocument pdf(List<EtiquetteItem> items, EtiquetteFormat format) throws Exception {
        return Loader.loadPDF(service.genererPdf(items, format));
    }

    private ResultActions api(String json) throws Exception {
        return mvc.perform(post("/api/etiquettes/pdf").with(users.preparateur()).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    @Test
    void thermiqueUneEtiquetteParPage() throws Exception {
        try (PDDocument doc = pdf(List.of(new EtiquetteItem(lotA, 3), new EtiquetteItem(lotB, 2)),
                EtiquetteFormat.THERMIQUE)) {
            assertThat(doc.getNumberOfPages()).isEqualTo(5);
            PDRectangle page = doc.getPage(0).getMediaBox();
            assertThat(page.getWidth()).isCloseTo(141.73f, within(0.1f));
            assertThat(page.getHeight()).isCloseTo(113.39f, within(0.1f));
        }
    }

    @Test
    void a4VingtQuatreParPage() throws Exception {
        try (PDDocument doc = pdf(List.of(new EtiquetteItem(lotA, 25)), EtiquetteFormat.A4)) {
            assertThat(doc.getNumberOfPages()).isEqualTo(2);
            PDRectangle page = doc.getPage(0).getMediaBox();
            assertThat(page.getWidth()).isCloseTo(PDRectangle.A4.getWidth(), within(0.1f));
            assertThat(page.getHeight()).isCloseTo(PDRectangle.A4.getHeight(), within(0.1f));
        }
    }

    @Test
    void contenuTexte() throws Exception {
        try (PDDocument doc = pdf(List.of(new EtiquetteItem(lotA, 1)), EtiquetteFormat.THERMIQUE)) {
            String texte = new PDFTextStripper().getText(doc);
            assertThat(texte).contains("Compresse stérile 10x10", "Code : P00001", "Lot : AB1", "30/06/2027",
                    EtiquetteService.codeInterne(lotA));
        }
    }

    @Test
    void codeBarreRelisible() throws Exception {
        // 203 dpi : la résolution de l'étiqueteuse thermique (barres d'environ 2,5 points d'impression).
        for (int dpi : new int[] {300, 203}) {
            for (EtiquetteFormat format : EtiquetteFormat.values()) {
                try (PDDocument doc = pdf(List.of(new EtiquetteItem(lotA, 1)), format)) {
                    BufferedImage image = new PDFRenderer(doc).renderImageWithDPI(0, dpi, ImageType.GRAY);
                    Result r = new MultiFormatReader().decode(
                            new BinaryBitmap(new HybridBinarizer(new BufferedImageLuminanceSource(image))),
                            Map.of(DecodeHintType.TRY_HARDER, Boolean.TRUE));
                    assertThat(r.getText()).as("%s à %d dpi", format, dpi)
                            .isEqualTo(EtiquetteService.codeInterne(lotA));
                    assertThat(r.getBarcodeFormat()).isEqualTo(BarcodeFormat.CODE_128);
                }
            }
        }
    }

    @Test
    void codeBarreAuPlus32mmDeLongSur13mmDeHaut() throws Exception {
        for (EtiquetteFormat format : EtiquetteFormat.values()) {
            try (PDDocument doc = pdf(List.of(new EtiquetteItem(lotA, 1)), format)) {
                double[] mm = barres(new PDFRenderer(doc).renderImageWithDPI(0, 300, ImageType.GRAY), 300);
                assertThat(mm[0]).as("longueur des barres en %s", format).isBetween(31.5, 32.1);
                assertThat(mm[1]).as("hauteur des barres en %s", format).isBetween(12.5, 13.1);
            }
        }
    }

    /**
     * Longueur et hauteur (mm) du code-barres : les colonnes qui portent un trait noir vertical de plus de 5 mm.
     * Le texte de l'étiquette n'en a pas (7 pt au plus).
     */
    private static double[] barres(BufferedImage image, int dpi) {
        double pxParMm = dpi / 25.4;
        int seuil = (int) Math.round(5 * pxParMm);
        int gauche = Integer.MAX_VALUE;
        int droite = -1;
        int hauteur = 0;
        for (int x = 0; x < image.getWidth(); x++) {
            int suite = 0;
            int plusLongue = 0;
            for (int y = 0; y < image.getHeight(); y++) {
                suite = (image.getRGB(x, y) & 0xFF) < 128 ? suite + 1 : 0;
                plusLongue = Math.max(plusLongue, suite);
            }
            if (plusLongue >= seuil) {
                gauche = Math.min(gauche, x);
                droite = Math.max(droite, x);
                hauteur = Math.max(hauteur, plusLongue);
            }
        }
        return new double[] {(droite - gauche + 1) / pxParMm, hauteur / pxParMm};
    }

    @Test
    void nomHorsWinAnsi() throws Exception {
        long p = f.produit("P00002", "Compresse ≤ 10 cm شاش", 10, 0, "1.00");
        long lot = f.lot(p, "X1", LocalDate.of(2027, 6, 30), "1.0000");
        try (PDDocument doc = pdf(List.of(new EtiquetteItem(lot, 1)), EtiquetteFormat.THERMIQUE)) {
            assertThat(new PDFTextStripper().getText(doc)).contains("Compresse ? 10 cm");
        }
    }

    @Test
    void codeInterne() {
        assertThat(EtiquetteService.codeInterne(42)).isEqualTo("L00000042");
    }

    @Test
    void pdfViaApi() throws Exception {
        api("{\"format\":\"A4\",\"items\":[{\"lotId\":%d,\"nombre\":2}]}".formatted(lotA))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF))
                .andExpect(header().string("Content-Disposition", "inline; filename=\"etiquettes.pdf\""));
    }

    @Test
    void tropDEtiquettes() throws Exception {
        api("{\"format\":\"THERMIQUE\",\"items\":[{\"lotId\":%d,\"nombre\":2000},{\"lotId\":%d,\"nombre\":1}]}"
                .formatted(lotA, lotB))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("NOMBRE_ETIQUETTES_INVALIDE"));
    }

    @Test
    void nombreNulRefuse() throws Exception {
        api("{\"format\":\"THERMIQUE\",\"items\":[{\"lotId\":%d,\"nombre\":0}]}".formatted(lotA))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("NOMBRE_ETIQUETTES_INVALIDE"));
    }

    @Test
    void lotInconnu() throws Exception {
        api("{\"format\":\"THERMIQUE\",\"items\":[{\"lotId\":99999999,\"nombre\":1}]}")
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("LOT_INTROUVABLE"));
    }

    @Test
    void consultationNePeutPasImprimer() throws Exception {
        mvc.perform(post("/api/etiquettes/pdf").with(users.consultation()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"format\":\"A4\",\"items\":[{\"lotId\":%d,\"nombre\":1}]}".formatted(lotA)))
                .andExpect(status().isForbidden());
    }
}
