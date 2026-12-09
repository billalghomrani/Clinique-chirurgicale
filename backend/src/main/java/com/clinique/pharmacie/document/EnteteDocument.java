package com.clinique.pharmacie.document;

import com.clinique.pharmacie.etablissement.Identite;
import java.io.IOException;
import java.io.UncheckedIOException;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;

/**
 * En-tête des documents A4 de l'établissement (maquette du bon de demande) : logo à gauche, nom arabe
 * au-dessus du nom français, ligne d'activité, puis un filet bleu marine sur toute la largeur.
 * Une instance par document : le logo n'y est embarqué qu'une fois, même sur plusieurs pages.
 */
public final class EnteteDocument {

    /** Marge de la page, en points, sur les quatre côtés. */
    public static final float MARGE = 36f;

    private static final float HAUTEUR_LOGO = 64f;
    private static final float ECART_LOGO = 14f;
    private static final float TAILLE_NOM_AR = 18f;
    private static final float TAILLE_NOM_FR = 15f;
    private static final float TAILLE_NOM_FR_MIN = 10f;
    private static final float TAILLE_ACTIVITE = 9f;
    private static final float EPAISSEUR_FILET = 3f;

    private final PDDocument doc;
    private final PolicesPdf polices;
    private final Identite identite;
    private PDImageXObject logo;

    public EnteteDocument(PDDocument doc, PolicesPdf polices, Identite identite) {
        this.doc = doc;
        this.polices = polices;
        this.identite = identite;
    }

    /** Dessine l'en-tête en haut de la page et renvoie l'ordonnée disponible juste en dessous. */
    public float dessiner(PDPageContentStream cs, PDRectangle page) {
        try {
            float haut = page.getHeight() - MARGE;
            float droite = page.getWidth() - MARGE;

            PDImageXObject image = logo();
            float largeurLogo = HAUTEUR_LOGO * image.getWidth() / image.getHeight();
            cs.drawImage(image, MARGE, haut - HAUTEUR_LOGO, largeurLogo, HAUTEUR_LOGO);

            float x = MARGE + largeurLogo + ECART_LOGO;
            float disponible = droite - x;
            float tailleFr = TAILLE_NOM_FR;
            while (tailleFr > TAILLE_NOM_FR_MIN && polices.largeur(identite.nomFr(), tailleFr, true) > disponible) {
                tailleFr -= 0.5f;
            }
            float largeurFr = Math.min(polices.largeur(identite.nomFr(), tailleFr, true), disponible);
            float largeurAr = polices.largeur(identite.nomAr(), TAILLE_NOM_AR, true);
            float finBloc = Math.min(droite, Math.max(x + largeurFr, x + largeurAr));

            cs.setNonStrokingColor(CouleursPdf.BLEU);
            polices.ecrireADroite(cs, identite.nomAr(), TAILLE_NOM_AR, true, finBloc, haut - 20);
            polices.ecrire(cs, identite.nomFr(), tailleFr, true, x, haut - 40);
            cs.setNonStrokingColor(CouleursPdf.TEXTE_DISCRET);
            polices.ecrire(cs, identite.activite(), TAILLE_ACTIVITE, false, x, haut - 56);

            float yFilet = haut - HAUTEUR_LOGO - 6;
            cs.setStrokingColor(CouleursPdf.MARINE);
            cs.setLineWidth(EPAISSEUR_FILET);
            cs.moveTo(MARGE, yFilet);
            cs.lineTo(droite, yFilet);
            cs.stroke();
            cs.setNonStrokingColor(CouleursPdf.TEXTE);
            cs.setLineWidth(1f);
            return yFilet - 18;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private PDImageXObject logo() throws IOException {
        if (logo == null) {
            logo = PDImageXObject.createFromByteArray(doc, identite.logoPng(), "logo");
        }
        return logo;
    }
}
