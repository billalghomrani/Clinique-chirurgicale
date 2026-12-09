package com.clinique.pharmacie.demande;

import static org.assertj.core.api.Assertions.assertThat;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

import javax.imageio.ImageIO;

import com.clinique.pharmacie.demande.DemandeDtos.DemandeResponse;
import com.clinique.pharmacie.demande.DemandeDtos.LigneDemandeResponse;
import com.clinique.pharmacie.demande.DemandeDtos.LigneEnvoiResponse;
import com.clinique.pharmacie.etablissement.Identite;
import com.clinique.pharmacie.etiquette.EtiquetteService;
import com.google.zxing.BinaryBitmap;
import com.google.zxing.DecodeHintType;
import com.google.zxing.MultiFormatReader;
import com.google.zxing.Result;
import com.google.zxing.client.j2se.BufferedImageLuminanceSource;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.multi.GenericMultipleBarcodeReader;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.rendering.ImageType;
import org.apache.pdfbox.rendering.PDFRenderer;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;

class BonTransfertPdfTest {

    static Identite identite() throws Exception {
        BufferedImage image = new BufferedImage(40, 40, BufferedImage.TYPE_INT_ARGB);
        var sortie = new ByteArrayOutputStream();
        ImageIO.write(image, "png", sortie);
        return new Identite("Etablissement Hospitalier Rose des Sables", null, "Rose des Sables",
                "Médico-Chirurgicale – Gynéco-Obstétrique", "Cité El Wiam, Laghouat", "020 774 329",
                "cliniquerosedessables@gmail.com", "19/B/0923824-00/03", "001903092382429", "001903019002750",
                "03011261291", "00100301030000110903", sortie.toByteArray());
    }

    /** Demande expédiée de {@code lignes} lots ; le premier est le lot 42 « LOT-A » de 250 seringues. */
    static DemandeResponse demande(int lignes) {
        OffsetDateTime expediee = OffsetDateTime.parse("2026-12-08T10:15:00+01:00");
        List<LigneDemandeResponse> demandees = new ArrayList<>();
        List<LigneEnvoiResponse> envois = new ArrayList<>();
        for (int i = 0; i < lignes; i++) {
            long lot = 42 + i;
            String nom = i == 0 ? "Seringue 5 ml Luer Lock stérile à usage unique" : "Compresse stérile " + i;
            demandees.add(new LigneDemandeResponse(100 + i, 10 + i, "P" + i, nom, i == 0 ? "3 pièces, 5 ml" : null,
                    "pièce", 100, 250, 250, null, null, 250, 0));
            envois.add(new LigneEnvoiResponse(1000 + i, 100 + i, 10 + i, nom, "pièce", 100, lot,
                    i == 0 ? "LOT-A" : "LOT-" + i, LocalDate.of(2027, 3, 31), EtiquetteService.codeInterne(lot),
                    250, null, null, null, null, null, null, null));
        }
        return new DemandeResponse(7, "DEM-2026-00042", 3, "Chirurgie – Bloc 1", StatutDemande.EXPEDIEE, true, null,
                null, "Test satellite", expediee.minusHours(2), expediee.minusHours(1), "Test pharmacien",
                expediee.minusMinutes(30), "Test preparateur", expediee, null, null, null, demandees, envois);
    }

    private static String texte(byte[] pdf) throws Exception {
        try (PDDocument doc = Loader.loadPDF(pdf)) {
            return new PDFTextStripper().getText(doc);
        }
    }

    @Test
    void contientLesInformations() throws Exception {
        String texte = texte(BonTransfertPdf.generer(identite(), demande(1)));
        assertThat(texte).contains("Bon de transfert", "DEM-2026-00042", "Chirurgie – Bloc 1", "LOT-A", "L00000042",
                "Expédié par", "Reçu par", "URGENT", "08/12/2026 10:15", "Test preparateur", "250 pièces",
                "2 boîtes + 50", "31/03/2027", "Page 1 / 1");
    }

    @Test
    void codeBarresLisible() throws Exception {
        try (PDDocument doc = Loader.loadPDF(BonTransfertPdf.generer(identite(), demande(1)))) {
            BufferedImage image = new PDFRenderer(doc).renderImageWithDPI(0, 300, ImageType.GRAY);
            Result[] codes = new GenericMultipleBarcodeReader(new MultiFormatReader()).decodeMultiple(
                    new BinaryBitmap(new HybridBinarizer(new BufferedImageLuminanceSource(image))),
                    Map.of(DecodeHintType.TRY_HARDER, Boolean.TRUE));
            assertThat(Arrays.stream(codes).map(Result::getText)).contains("L00000042");
        }
    }

    @Test
    void plusieursPages() throws Exception {
        byte[] pdf = BonTransfertPdf.generer(identite(), demande(40));
        try (PDDocument doc = Loader.loadPDF(pdf)) {
            int pages = doc.getNumberOfPages();
            assertThat(pages).isGreaterThanOrEqualTo(2);
            String tout = new PDFTextStripper().getText(doc);
            assertThat(tout.split("Péremption", -1).length - 1).isGreaterThanOrEqualTo(2);
            PDFTextStripper derniere = new PDFTextStripper();
            derniere.setStartPage(pages);
            derniere.setEndPage(pages);
            assertThat(derniere.getText(doc)).contains("Reçu par", "Page " + pages + " / " + pages);
            assertThat(tout).contains("LOT-39");
            apercu(doc, pdf);
        }
    }

    /** Avec -Dapercu=<dossier> : écrit le PDF et ses pages en PNG pour les regarder. */
    private static void apercu(PDDocument doc, byte[] pdf) throws Exception {
        String dossier = System.getProperty("apercu");
        if (dossier == null) {
            return;
        }
        Path d = Files.createDirectories(Path.of(dossier));
        Files.write(d.resolve("bon-transfert.pdf"), pdf);
        PDFRenderer rendu = new PDFRenderer(doc);
        for (int i = 0; i < doc.getNumberOfPages(); i++) {
            ImageIO.write(rendu.renderImageWithDPI(i, 110), "png", d.resolve("bon-transfert-" + (i + 1) + ".png").toFile());
        }
    }
}
