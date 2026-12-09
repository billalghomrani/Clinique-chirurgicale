package com.clinique.pharmacie.achat;

import com.clinique.pharmacie.achat.BonDemandeDtos.BonResponse;
import com.clinique.pharmacie.achat.BonDemandeDtos.LigneBonResponse;
import com.clinique.pharmacie.document.CouleursPdf;
import com.clinique.pharmacie.document.EnteteDocument;
import com.clinique.pharmacie.document.PdfText;
import com.clinique.pharmacie.document.PolicesPdf;
import com.clinique.pharmacie.document.TexteArabe;
import com.clinique.pharmacie.etablissement.Identite;
import com.clinique.pharmacie.reception.ModeQuantite;
import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.PDPageContentStream.AppendMode;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.util.Matrix;

/**
 * Bon de demande imprimé au modèle de l'établissement. Aucun prix n'y figure : les colonnes de prix et les
 * totaux restent vides, le fournisseur les remplit sur sa proforma.
 */
public final class BonDemandePdf {

    private static final PDRectangle FORMAT = PDRectangle.A4;
    private static final float MARGE = EnteteDocument.MARGE;
    private static final float LARGEUR = FORMAT.getWidth() - 2 * MARGE;
    /** Plus rien n'est dessiné sous cette ordonnée, réservée au pied de page. */
    private static final float BAS = MARGE + 40;

    private static final String[] COLONNES = {"Code", "Désignations", "QTS", "PU HT", "Montant HT", "TVA %"};
    private static final float[] LARGEURS = {42, 236, 68, 62, 73, LARGEUR - 481};
    private static final float HAUTEUR_TITRES = 22;
    private static final float HAUTEUR_LIGNE_MIN = 24;
    private static final int LIGNES_MIN = 8;
    private static final float TAILLE_NOM = 9;
    private static final float INTERLIGNE_NOM = 11;
    private static final float TAILLE_FORME = 7.5f;

    private static final String[] TOTAUX = {"Total HT 19 %", "Total HT 9 %", "Total HT", "Total TVA", "Total TTC"};
    private static final float HAUTEUR_TOTAL = 18;
    /** Hauteur de la fin du bon : totaux, « Arrêté… », signature. */
    private static final float HAUTEUR_FIN = 16 + TOTAUX.length * HAUTEUR_TOTAL + 110;

    static final String FILIGRANE = "APERÇU – NON VALIDÉ";
    static final String PIED = "N'hésitez pas à nous contacter si vous souhaitez des renseignements "
            + "complémentaires concernant cette commande.";
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    private BonDemandePdf() {
    }

    /** Quantité telle qu'imprimée : « 1 boîte », « 10 boîtes », « 5 pièces », « 2 ml ». */
    public static String quantite(int quantite, ModeQuantite mode, String uniteBase) {
        if (mode == ModeQuantite.BOITE) {
            return quantite + (quantite > 1 ? " boîtes" : " boîte");
        }
        String unite = uniteBase == null ? "" : uniteBase.strip();
        String fin = unite.toLowerCase(Locale.ROOT);
        boolean invariable = unite.length() <= 2 || fin.endsWith("s") || fin.endsWith("x") || fin.endsWith("z");
        return quantite + " " + unite + (quantite > 1 && !invariable ? "s" : "");
    }

    /** {@code apercu} : bon encore en brouillon, imprimé avec un filigrane « non validé ». */
    public static byte[] generer(BonResponse bon, Identite identite, boolean apercu) {
        try (PDDocument doc = new PDDocument()) {
            new Mise(doc, bon, identite, apercu).dessiner();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            doc.save(out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** Une ligne du tableau prête à dessiner ; {@code nom} vide pour une ligne de remplissage. */
    private record Rangee(List<String> nom, String forme, String quantite, float hauteur) {
    }

    /** État de la mise en page d'un document : page courante, flux de dessin, ordonnée courante. */
    private static final class Mise {

        private final PDDocument doc;
        private final BonResponse bon;
        private final Identite identite;
        private final boolean apercu;
        private final PolicesPdf polices;
        private final EnteteDocument entete;
        private PDPageContentStream cs;
        private float y;

        Mise(PDDocument doc, BonResponse bon, Identite identite, boolean apercu) {
            this.doc = doc;
            this.bon = bon;
            this.identite = identite;
            this.apercu = apercu;
            this.polices = new PolicesPdf(doc);
            this.entete = new EnteteDocument(doc, polices, identite);
        }

        void dessiner() throws IOException {
            nouvellePage();
            parties();
            titresTableau();
            List<Rangee> rangees = rangees();
            for (int i = 0; i < rangees.size(); i++) {
                Rangee r = rangees.get(i);
                // La dernière rangée emmène les totaux avec elle : jamais de totaux seuls, sans tableau.
                float besoin = r.hauteur() + (i == rangees.size() - 1 ? HAUTEUR_FIN : 0);
                if (y - besoin < BAS) {
                    nouvellePage();
                    titresTableau();
                }
                rangee(r);
            }
            fin();
            cs.close();
            piedsDePage();
        }

        private void nouvellePage() throws IOException {
            if (cs != null) {
                cs.close();
            }
            PDPage page = new PDPage(FORMAT);
            doc.addPage(page);
            cs = new PDPageContentStream(doc, page);
            if (apercu) {
                filigrane();
            }
            y = entete.dessiner(cs, FORMAT);
        }

        private void filigrane() throws IOException {
            float taille = 50;
            float largeur = polices.largeur(FILIGRANE, taille, true);
            Matrix m = Matrix.getRotateInstance(Math.toRadians(45), FORMAT.getWidth() / 2, FORMAT.getHeight() / 2);
            m.translate(-largeur / 2, -taille / 3);
            cs.setNonStrokingColor(CouleursPdf.FILIGRANE);
            cs.beginText();
            cs.setFont(polices.grasse(), taille);
            cs.setTextMatrix(m);
            cs.showText(polices.prepare(FILIGRANE, true));
            cs.endText();
            cs.setNonStrokingColor(CouleursPdf.TEXTE);
        }

        /** Identifiants légaux et numéro à gauche ; titre et fournisseur à droite. */
        private void parties() throws IOException {
            float haut = y;
            String[][] legal = {{"R.C :", identite.registreCommerce()}, {"NIF :", identite.nif()},
                    {"NIS :", identite.nis()}, {"Art :", identite.article()}, {"RIB :", identite.rib()}};
            float hauteurLegal = legal.length * 14 + 14;
            rectangle(MARGE, haut - hauteurLegal, 300, hauteurLegal, CouleursPdf.FOND, null);
            for (int i = 0; i < legal.length; i++) {
                float ligne = haut - 17 - i * 14;
                cs.setNonStrokingColor(CouleursPdf.MARINE);
                polices.ecrire(cs, legal[i][0], 8.5f, true, MARGE + 10, ligne);
                cs.setNonStrokingColor(CouleursPdf.TEXTE);
                polices.ecrire(cs, legal[i][1], 8.5f, false, MARGE + 60, ligne);
            }

            float largeurDroite = 190;
            float xDroite = MARGE + LARGEUR - largeurDroite;
            float centre = xDroite + largeurDroite / 2;
            rectangle(xDroite, haut - 30, largeurDroite, 30, CouleursPdf.FOND, null);
            cs.setNonStrokingColor(CouleursPdf.MARINE);
            polices.ecrireCentre(cs, "Bon de Demande", 16, true, centre, haut - 20.5f);

            float hautFournisseur = haut - 40;
            float hauteurFournisseur = hauteurLegal - 40;
            cs.setLineDashPattern(new float[] {3, 2}, 0);
            rectangle(xDroite, hautFournisseur - hauteurFournisseur, largeurDroite, hauteurFournisseur, null,
                    CouleursPdf.BORDURE);
            cs.setLineDashPattern(new float[] {}, 0);
            cs.setNonStrokingColor(CouleursPdf.TEXTE_DISCRET);
            polices.ecrireCentre(cs, "Fournisseur :", 8, false, centre, hautFournisseur - 14);
            cs.setNonStrokingColor(CouleursPdf.TEXTE);
            String nom = bon.fournisseurNom();
            float taille = ajuster(nom, 11, 7, largeurDroite - 16);
            polices.ecrireCentre(cs, tronquer(nom, taille, true, largeurDroite - 16), taille, true, centre,
                    hautFournisseur - 31);

            float ligne = haut - hauteurLegal - 18;
            polices.ecrire(cs, "Numéro :", 10, true, MARGE, ligne);
            polices.ecrire(cs, bon.numero(), 10, true, MARGE + 60, ligne);
            polices.ecrire(cs, "Date :", 10, true, MARGE, ligne - 16);
            polices.ecrire(cs, bon.dateBon().format(DATE), 10, true, MARGE + 60, ligne - 16);
            y = ligne - 16 - 20;
        }

        private List<Rangee> rangees() {
            float largeurNom = LARGEURS[1] - 14;
            List<Rangee> rangees = new ArrayList<>();
            for (LigneBonResponse l : bon.lignes()) {
                List<String> nom = TexteArabe.contientArabe(l.produitNom())
                        ? List.of(tronquer(l.produitNom(), TAILLE_NOM, true, largeurNom))
                        : PdfText.lignes(polices.prepare(l.produitNom(), true), polices.grasse(), TAILLE_NOM,
                                largeurNom, 2);
                String forme = l.formeDosage() == null || l.formeDosage().isBlank() ? null
                        : tronquer(l.formeDosage(), TAILLE_FORME, false, largeurNom);
                float bloc = nom.size() * INTERLIGNE_NOM + (forme == null ? 0 : 9);
                rangees.add(new Rangee(nom, forme, quantite(l.quantite(), l.mode(), l.uniteBase()),
                        Math.max(HAUTEUR_LIGNE_MIN, bloc + 13)));
            }
            while (rangees.size() < LIGNES_MIN) {
                rangees.add(new Rangee(List.of(), null, null, HAUTEUR_LIGNE_MIN));
            }
            return rangees;
        }

        private void titresTableau() throws IOException {
            rectangle(MARGE, y - HAUTEUR_TITRES, LARGEUR, HAUTEUR_TITRES, CouleursPdf.MARINE, null);
            cs.setNonStrokingColor(Color.WHITE);
            float x = MARGE;
            for (int i = 0; i < COLONNES.length; i++) {
                polices.ecrireCentre(cs, COLONNES[i], 8.5f, true, x + LARGEURS[i] / 2, y - 14.5f);
                x += LARGEURS[i];
            }
            cs.setNonStrokingColor(CouleursPdf.TEXTE);
            y -= HAUTEUR_TITRES;
        }

        private void rangee(Rangee r) throws IOException {
            float haut = y;
            float bas = y - r.hauteur();
            cs.setStrokingColor(CouleursPdf.BORDURE);
            cs.setLineWidth(0.75f);
            cs.addRect(MARGE, bas, LARGEUR, r.hauteur());
            float x = MARGE;
            for (int i = 0; i < LARGEURS.length - 1; i++) {
                x += LARGEURS[i];
                cs.moveTo(x, haut);
                cs.lineTo(x, bas);
            }
            cs.stroke();

            float bloc = r.nom().size() * INTERLIGNE_NOM + (r.forme() == null ? 0 : 9);
            float ligne = haut - (r.hauteur() - bloc) / 2 - 8;
            float xNom = MARGE + LARGEURS[0] + 7;
            cs.setNonStrokingColor(CouleursPdf.TEXTE);
            for (String morceau : r.nom()) {
                polices.ecrire(cs, morceau, TAILLE_NOM, true, xNom, ligne);
                ligne -= INTERLIGNE_NOM;
            }
            if (r.forme() != null) {
                cs.setNonStrokingColor(CouleursPdf.TEXTE_DISCRET);
                polices.ecrire(cs, r.forme(), TAILLE_FORME, false, xNom, ligne + 1.5f);
                cs.setNonStrokingColor(CouleursPdf.TEXTE);
            }
            if (r.quantite() != null) {
                float centre = MARGE + LARGEURS[0] + LARGEURS[1] + LARGEURS[2] / 2;
                polices.ecrireCentre(cs, r.quantite(), 9, false, centre, haut - r.hauteur() / 2 - 3);
            }
            y = bas;
        }

        /** Cadre des totaux (vide), phrase « Arrêté… » avec sa ligne à remplir, emplacement de la signature. */
        private void fin() throws IOException {
            float largeurLibelle = 130;
            float largeurValeur = 100;
            float x = MARGE + LARGEUR - largeurLibelle - largeurValeur;
            float haut = y - 16;
            for (int i = 0; i < TOTAUX.length; i++) {
                float bas = haut - HAUTEUR_TOTAL;
                rectangle(x, bas, largeurLibelle, HAUTEUR_TOTAL, CouleursPdf.FOND, CouleursPdf.BORDURE);
                rectangle(x + largeurLibelle, bas, largeurValeur, HAUTEUR_TOTAL, null, CouleursPdf.BORDURE);
                cs.setNonStrokingColor(CouleursPdf.TEXTE);
                boolean dernier = i == TOTAUX.length - 1;
                polices.ecrire(cs, TOTAUX[i], 8.5f, dernier, x + 7, bas + 5.5f);
                haut = bas;
            }

            float ligne = haut - 30;
            polices.ecrire(cs, "Arrêté le présent bon à la somme de :", 10, false, MARGE, ligne);
            cs.setStrokingColor(CouleursPdf.BORDURE);
            cs.setLineWidth(0.75f);
            cs.setLineDashPattern(new float[] {3, 2}, 0);
            cs.moveTo(MARGE, ligne - 22);
            cs.lineTo(MARGE + LARGEUR, ligne - 22);
            cs.stroke();
            cs.setLineDashPattern(new float[] {}, 0);

            polices.ecrireCentre(cs, "Direction Commerciale", 10, true, MARGE + LARGEUR - 80, ligne - 56);
        }

        /** Filet, phrase du modèle et « Page n / N », ajoutés une fois le nombre de pages connu. */
        private void piedsDePage() throws IOException {
            int total = doc.getNumberOfPages();
            for (int i = 0; i < total; i++) {
                try (PDPageContentStream pied = new PDPageContentStream(doc, doc.getPage(i), AppendMode.APPEND,
                        true, true)) {
                    pied.setStrokingColor(CouleursPdf.BORDURE);
                    pied.setLineWidth(0.75f);
                    pied.moveTo(MARGE, MARGE + 26);
                    pied.lineTo(MARGE + LARGEUR, MARGE + 26);
                    pied.stroke();
                    pied.setNonStrokingColor(CouleursPdf.TEXTE_DISCRET);
                    float centre = MARGE + LARGEUR / 2;
                    polices.ecrireCentre(pied, PIED, 7.5f, false, centre, MARGE + 14);
                    polices.ecrireCentre(pied, "Page " + (i + 1) + " / " + total, 7.5f, false, centre, MARGE + 3);
                }
            }
        }

        /** Plus grande taille, entre {@code min} et {@code max}, à laquelle {@code texte} tient dans la largeur. */
        private float ajuster(String texte, float max, float min, float largeur) {
            float taille = max;
            while (taille > min && polices.largeur(texte, taille, true) > largeur) {
                taille -= 0.5f;
            }
            return taille;
        }

        /** Coupe un texte latin trop long avec « … » ; un texte arabe est laissé entier. */
        private String tronquer(String texte, float taille, boolean gras, float largeur) {
            if (texte == null || TexteArabe.contientArabe(texte)) {
                return texte;
            }
            String prepare = polices.prepare(texte, gras);
            return PdfText.lignes(prepare, gras ? polices.grasse() : polices.normale(), taille, largeur, 1).get(0);
        }

        private void rectangle(float x, float yBas, float largeur, float hauteur, Color fond, Color trait)
                throws IOException {
            if (fond != null) {
                cs.setNonStrokingColor(fond);
                cs.addRect(x, yBas, largeur, hauteur);
                cs.fill();
            }
            if (trait != null) {
                cs.setStrokingColor(trait);
                cs.setLineWidth(0.75f);
                cs.addRect(x, yBas, largeur, hauteur);
                cs.stroke();
            }
        }
    }
}
