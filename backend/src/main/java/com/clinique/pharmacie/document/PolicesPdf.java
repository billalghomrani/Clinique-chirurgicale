package com.clinique.pharmacie.document;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.font.PDType0Font;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;

/**
 * Polices d'un document : Helvetica pour le texte latin (comme les étiquettes), Amiri embarquée
 * (sous-ensemble) dès qu'un texte contient de l'arabe. Une instance par document, pour n'embarquer
 * la police arabe qu'une fois.
 */
public final class PolicesPdf {

    private static final String AMIRI = "/fonts/Amiri-Bold.ttf";
    private static final byte[] AMIRI_OCTETS = lire(AMIRI);

    private final PDDocument doc;
    private final PDFont normale = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
    private final PDFont grasse = new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD);
    private PDFont arabe;

    public PolicesPdf(PDDocument doc) {
        this.doc = doc;
    }

    /** Charge la police arabe dans {@code doc} (nouvel exemplaire à chaque appel). */
    public static PDFont arabe(PDDocument doc) {
        try {
            return PDType0Font.load(doc, new ByteArrayInputStream(AMIRI_OCTETS), true);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    public PDFont normale() {
        return normale;
    }

    public PDFont grasse() {
        return grasse;
    }

    public PDFont arabe() {
        if (arabe == null) {
            arabe = arabe(doc);
        }
        return arabe;
    }

    /** Écrit {@code texte} à partir de (x, y), ligne de base ; la couleur est celle déjà choisie sur {@code cs}. */
    public void ecrire(PDPageContentStream cs, String texte, float taille, boolean gras, float x, float y) {
        if (texte == null || texte.isBlank()) {
            return;
        }
        try {
            cs.beginText();
            cs.setFont(police(texte, gras), taille);
            cs.newLineAtOffset(x, y);
            cs.showText(prepare(texte, gras));
            cs.endText();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** Écrit {@code texte} de sorte qu'il se termine en {@code xFin}. */
    public void ecrireADroite(PDPageContentStream cs, String texte, float taille, boolean gras, float xFin, float y) {
        ecrire(cs, texte, taille, gras, xFin - largeur(texte, taille, gras), y);
    }

    /** Écrit {@code texte} centré sur {@code xCentre}. */
    public void ecrireCentre(PDPageContentStream cs, String texte, float taille, boolean gras, float xCentre, float y) {
        ecrire(cs, texte, taille, gras, xCentre - largeur(texte, taille, gras) / 2, y);
    }

    /** Largeur en points de {@code texte} tel que {@link #ecrire} le dessinerait. */
    public float largeur(String texte, float taille, boolean gras) {
        if (texte == null || texte.isBlank()) {
            return 0;
        }
        return PdfText.largeur(prepare(texte, gras), police(texte, gras), taille);
    }

    /** Texte prêt à dessiner : mis en forme si arabe, sinon nettoyé pour Helvetica. */
    public String prepare(String texte, boolean gras) {
        return TexteArabe.contientArabe(texte)
                ? TexteArabe.visuel(texte)
                : PdfText.sanitize(texte.strip(), gras ? grasse : normale);
    }

    public PDFont police(String texte, boolean gras) {
        if (TexteArabe.contientArabe(texte)) {
            return arabe();
        }
        return gras ? grasse : normale;
    }

    private static byte[] lire(String ressource) {
        try (InputStream in = PolicesPdf.class.getResourceAsStream(ressource)) {
            if (in == null) {
                throw new IllegalStateException("Police absente : " + ressource);
            }
            return in.readAllBytes();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
