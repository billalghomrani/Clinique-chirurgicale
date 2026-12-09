package com.clinique.pharmacie.document;

import static org.assertj.core.api.Assertions.assertThat;

import com.clinique.pharmacie.etablissement.Identite;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.List;
import javax.imageio.ImageIO;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.PDResources;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;

class EnteteDocumentTest {

    static Identite identite() throws Exception {
        BufferedImage image = new BufferedImage(40, 40, BufferedImage.TYPE_INT_ARGB);
        var sortie = new ByteArrayOutputStream();
        ImageIO.write(image, "png", sortie);
        return new Identite("Etablissement Hospitalier Rose des Sables", TexteArabeTest.NOM_ARABE, "Rose des Sables",
                "Médico-Chirurgicale – Gynéco-Obstétrique", "Cité El Wiam, Laghouat", "020 774 329",
                "cliniquerosedessables@gmail.com", "19/B/0923824-00/03", "001903092382429", "001903019002750",
                "03011261291", "00100301030000110903", sortie.toByteArray());
    }

    @Test
    void enteteContientNomsEtLogo() throws Exception {
        byte[] pdf;
        float sousEntete;
        try (PDDocument doc = new PDDocument()) {
            PDPage page = new PDPage(PDRectangle.A4);
            doc.addPage(page);
            var entete = new EnteteDocument(doc, new PolicesPdf(doc), identite());
            try (var cs = new PDPageContentStream(doc, page)) {
                sousEntete = entete.dessiner(cs, page.getMediaBox());
            }
            var sortie = new ByteArrayOutputStream();
            doc.save(sortie);
            pdf = sortie.toByteArray();
        }

        assertThat(sousEntete).isBetween(600f, 780f);
        try (PDDocument doc = Loader.loadPDF(pdf)) {
            String texte = new PDFTextStripper().getText(doc);
            assertThat(texte).contains("Etablissement Hospitalier Rose des Sables").contains("Médico-Chirurgicale");
            PDResources ressources = doc.getPage(0).getResources();
            List<COSName> images = new ArrayList<>();
            for (COSName nom : ressources.getXObjectNames()) {
                if (ressources.getXObject(nom) instanceof PDImageXObject) {
                    images.add(nom);
                }
            }
            assertThat(images).hasSize(1);
            List<String> polices = new ArrayList<>();
            for (COSName nom : ressources.getFontNames()) {
                polices.add(ressources.getFont(nom).getName());
            }
            assertThat(polices).anyMatch(n -> n.contains("Amiri"));
        }
    }
}
