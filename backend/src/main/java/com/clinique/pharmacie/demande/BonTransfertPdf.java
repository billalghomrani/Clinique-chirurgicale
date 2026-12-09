package com.clinique.pharmacie.demande;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import com.clinique.pharmacie.achat.BonDemandePdf;
import com.clinique.pharmacie.config.ClockConfig;
import com.clinique.pharmacie.demande.DemandeDtos.DemandeResponse;
import com.clinique.pharmacie.demande.DemandeDtos.LigneDemandeResponse;
import com.clinique.pharmacie.demande.DemandeDtos.LigneEnvoiResponse;
import com.clinique.pharmacie.document.CodeBarres;
import com.clinique.pharmacie.document.CouleursPdf;
import com.clinique.pharmacie.document.EnteteDocument;
import com.clinique.pharmacie.document.PdfText;
import com.clinique.pharmacie.document.PolicesPdf;
import com.clinique.pharmacie.document.TexteArabe;
import com.clinique.pharmacie.etablissement.Identite;
import com.clinique.pharmacie.reception.ModeQuantite;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.PDPageContentStream.AppendMode;
import org.apache.pdfbox.pdmodel.common.PDRectangle;

/**
 * Bon de transfert (conception §7.5) : accompagne l'envoi vers la pharmacie satellite. Une rangée par lot
 * envoyé, avec le code du lot en Code 128 : la pharmacie satellite le scanne à la réception.
 */
public final class BonTransfertPdf {

    private static final PDRectangle FORMAT = PDRectangle.A4;
    private static final float MARGE = EnteteDocument.MARGE;
    private static final float LARGEUR = FORMAT.getWidth() - 2 * MARGE;
    /** Plus rien n'est dessiné sous cette ordonnée, réservée au pied de page. */
    private static final float BAS = MARGE + 34;
    private static final float MM = 72f / 25.4f;

    private static final String[] COLONNES = {"Produit", "Lot", "Péremption", "Quantité", "Code"};
    private static final float LARGEUR_CODE = 40 * MM + 12;
    private static final float[] LARGEURS = {LARGEUR - 82 - 64 - 82 - LARGEUR_CODE, 82, 64, 82, LARGEUR_CODE};
    private static final float HAUTEUR_TITRES = 22;
    private static final float HAUTEUR_BARRES = 12 * MM;
    /** Hauteur minimale d'une rangée : code-barres, son texte et les marges. */
    private static final float HAUTEUR_LIGNE_MIN = HAUTEUR_BARRES + 22;
    private static final float TAILLE_NOM = 9;
    private static final float INTERLIGNE_NOM = 11;
    private static final float TAILLE_PETIT = 7.5f;
    private static final float HAUTEUR_SIGNATURES = 96;

    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter DATE_HEURE = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");

    private BonTransfertPdf() {
    }

    public static byte[] generer(Identite identite, DemandeResponse demande) {
        try (PDDocument doc = new PDDocument()) {
            new Mise(doc, identite, demande).dessiner();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            doc.save(out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** « 2 boîtes + 50 », « 1 boîte », ou null quand la quantité n'atteint pas une boîte. */
    static String equivalentBoites(int unites, int unitesParBoite) {
        if (unitesParBoite <= 1 || unites < unitesParBoite) {
            return null;
        }
        int boites = unites / unitesParBoite;
        int reste = unites % unitesParBoite;
        return boites + (boites > 1 ? " boîtes" : " boîte") + (reste > 0 ? " + " + reste : "");
    }

    private record Rangee(List<String> nom, String forme, String lot, String peremption, String quantite,
            String boites, String code, float hauteur) {
    }

    private static final class Mise {

        private final PDDocument doc;
        private final DemandeResponse demande;
        private final PolicesPdf polices;
        private final EnteteDocument entete;
        private PDPageContentStream cs;
        private float y;

        Mise(PDDocument doc, Identite identite, DemandeResponse demande) {
            this.doc = doc;
            this.demande = demande;
            this.polices = new PolicesPdf(doc);
            this.entete = new EnteteDocument(doc, polices, identite);
        }

        void dessiner() throws IOException {
            nouvellePage();
            titre();
            titresTableau();
            List<Rangee> rangees = rangees();
            for (int i = 0; i < rangees.size(); i++) {
                Rangee r = rangees.get(i);
                // La dernière rangée emmène les signatures : jamais de signatures seules sur une page.
                float besoin = r.hauteur() + (i == rangees.size() - 1 ? HAUTEUR_SIGNATURES : 0);
                if (y - besoin < BAS) {
                    nouvellePage();
                    titresTableau();
                }
                rangee(r);
            }
            if (y - HAUTEUR_SIGNATURES < BAS) {
                nouvellePage();
            }
            signatures();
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
            y = entete.dessiner(cs, FORMAT);
        }

        /** Titre, mention « URGENT », puis demande et pharmacie à gauche, date et préparateur à droite. */
        private void titre() throws IOException {
            float haut = y - 4;
            cs.setNonStrokingColor(CouleursPdf.MARINE);
            polices.ecrire(cs, "Bon de transfert", 18, true, MARGE, haut - 18);
            if (demande.urgent()) {
                float largeur = polices.largeur("URGENT", 10, true) + 16;
                float x = MARGE + LARGEUR - largeur;
                cs.setNonStrokingColor(CouleursPdf.MARINE);
                cs.addRect(x, haut - 21, largeur, 18);
                cs.fill();
                cs.setNonStrokingColor(Color.WHITE);
                polices.ecrireCentre(cs, "URGENT", 10, true, x + largeur / 2, haut - 15.5f);
            }
            float ligne = haut - 42;
            String expediee = demande.expedieeLe() == null ? ""
                    : demande.expedieeLe().atZoneSameInstant(ClockConfig.ZONE).format(DATE_HEURE);
            float milieu = MARGE + LARGEUR / 2 + 10;
            champ("Demande :", demande.numero(), MARGE, ligne, LARGEUR / 2 - 20);
            champ("Expédiée le :", expediee, milieu, ligne, LARGEUR / 2 - 10);
            champ("Pharmacie :", demande.emplacementNom(), MARGE, ligne - 16, LARGEUR / 2 - 20);
            champ("Préparée par :", demande.expedieePar(), milieu, ligne - 16, LARGEUR / 2 - 10);
            y = ligne - 16 - 18;
        }

        private void champ(String libelle, String valeur, float x, float ligne, float largeur) throws IOException {
            cs.setNonStrokingColor(CouleursPdf.TEXTE_DISCRET);
            polices.ecrire(cs, libelle, 9.5f, false, x, ligne);
            float decalage = polices.largeur(libelle, 9.5f, false) + 6;
            cs.setNonStrokingColor(CouleursPdf.TEXTE);
            polices.ecrire(cs, tronquer(valeur, 10, true, largeur - decalage), 10, true, x + decalage, ligne);
        }

        private List<Rangee> rangees() {
            Map<Long, LigneDemandeResponse> lignes = demande.lignes().stream()
                    .collect(Collectors.toMap(LigneDemandeResponse::id, Function.identity()));
            float largeurNom = LARGEURS[0] - 14;
            List<Rangee> rangees = new ArrayList<>();
            for (LigneEnvoiResponse e : demande.envois()) {
                LigneDemandeResponse ligne = lignes.get(e.ligneDemandeId());
                String formeDosage = ligne == null ? null : ligne.formeDosage();
                List<String> nom = TexteArabe.contientArabe(e.produitNom())
                        ? List.of(e.produitNom())
                        : PdfText.lignes(polices.prepare(e.produitNom(), true), polices.grasse(), TAILLE_NOM,
                                largeurNom, 2);
                String forme = formeDosage == null || formeDosage.isBlank() ? null
                        : tronquer(formeDosage, TAILLE_PETIT, false, largeurNom);
                float bloc = nom.size() * INTERLIGNE_NOM + (forme == null ? 0 : 9);
                rangees.add(new Rangee(nom, forme, tronquer(e.numeroLot(), 9, true, LARGEURS[1] - 10),
                        e.datePeremption().format(DATE),
                        BonDemandePdf.quantite(e.quantiteEnvoyee(), ModeQuantite.UNITE, e.uniteBase()),
                        equivalentBoites(e.quantiteEnvoyee(), e.unitesParBoite()), e.codeLot(),
                        Math.max(HAUTEUR_LIGNE_MIN, bloc + 16)));
            }
            return rangees;
        }

        private void titresTableau() throws IOException {
            cs.setNonStrokingColor(CouleursPdf.MARINE);
            cs.addRect(MARGE, y - HAUTEUR_TITRES, LARGEUR, HAUTEUR_TITRES);
            cs.fill();
            cs.setNonStrokingColor(Color.WHITE);
            float x = MARGE;
            for (int i = 0; i < COLONNES.length; i++) {
                if (i == 0) {
                    polices.ecrire(cs, COLONNES[i], 8.5f, true, x + 7, y - 14.5f);
                } else {
                    polices.ecrireCentre(cs, COLONNES[i], 8.5f, true, x + LARGEURS[i] / 2, y - 14.5f);
                }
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
            float milieu = haut - r.hauteur() / 2;

            float bloc = r.nom().size() * INTERLIGNE_NOM + (r.forme() == null ? 0 : 9);
            float ligne = haut - (r.hauteur() - bloc) / 2 - 8;
            float xNom = MARGE + 7;
            cs.setNonStrokingColor(CouleursPdf.TEXTE);
            for (String morceau : r.nom()) {
                polices.ecrire(cs, morceau, TAILLE_NOM, true, xNom, ligne);
                ligne -= INTERLIGNE_NOM;
            }
            if (r.forme() != null) {
                cs.setNonStrokingColor(CouleursPdf.TEXTE_DISCRET);
                polices.ecrire(cs, r.forme(), TAILLE_PETIT, false, xNom, ligne + 1.5f);
                cs.setNonStrokingColor(CouleursPdf.TEXTE);
            }

            float xLot = MARGE + LARGEURS[0];
            polices.ecrireCentre(cs, r.lot(), 9, true, xLot + LARGEURS[1] / 2, milieu - 3);
            float xPeremption = xLot + LARGEURS[1];
            polices.ecrireCentre(cs, r.peremption(), 9, false, xPeremption + LARGEURS[2] / 2, milieu - 3);
            float centreQuantite = xPeremption + LARGEURS[2] + LARGEURS[3] / 2;
            if (r.boites() == null) {
                polices.ecrireCentre(cs, r.quantite(), 9.5f, true, centreQuantite, milieu - 3);
            } else {
                polices.ecrireCentre(cs, r.quantite(), 9.5f, true, centreQuantite, milieu + 2);
                cs.setNonStrokingColor(CouleursPdf.TEXTE_DISCRET);
                polices.ecrireCentre(cs, r.boites(), TAILLE_PETIT, false, centreQuantite, milieu - 9);
                cs.setNonStrokingColor(CouleursPdf.TEXTE);
            }

            float xCode = MARGE + LARGEUR - LARGEURS[4];
            float basBarres = milieu - HAUTEUR_BARRES / 2 + 4;
            cs.setNonStrokingColor(Color.BLACK);
            CodeBarres.dessiner(cs, r.code(), xCode + 6, basBarres, LARGEURS[4] - 12, HAUTEUR_BARRES);
            cs.setNonStrokingColor(CouleursPdf.TEXTE);
            polices.ecrireCentre(cs, r.code(), TAILLE_PETIT, false, xCode + LARGEURS[4] / 2, basBarres - 8.5f);
            y = bas;
        }

        /** Deux cadres côte à côte : « Expédié par » (pharmacie centrale) et « Reçu par » (pharmacie satellite). */
        private void signatures() throws IOException {
            float haut = y - 18;
            float ecart = 16;
            float largeur = (LARGEUR - ecart) / 2;
            String[] titres = {"Expédié par", "Reçu par"};
            for (int i = 0; i < titres.length; i++) {
                float x = MARGE + i * (largeur + ecart);
                float hauteur = HAUTEUR_SIGNATURES - 22;
                cs.setStrokingColor(CouleursPdf.BORDURE);
                cs.setLineWidth(0.75f);
                cs.addRect(x, haut - hauteur, largeur, hauteur);
                cs.stroke();
                cs.setNonStrokingColor(CouleursPdf.FOND);
                cs.addRect(x, haut - 20, largeur, 20);
                cs.fill();
                cs.setNonStrokingColor(CouleursPdf.MARINE);
                polices.ecrire(cs, titres[i], 9.5f, true, x + 8, haut - 14);
                cs.setNonStrokingColor(CouleursPdf.TEXTE_DISCRET);
                polices.ecrireADroite(cs, "Nom, date et signature", TAILLE_PETIT, false, x + largeur - 8, haut - 13.5f);
            }
            cs.setNonStrokingColor(CouleursPdf.TEXTE);
            y = haut - HAUTEUR_SIGNATURES;
        }

        /** Filet et « Page n / N », ajoutés une fois le nombre de pages connu. */
        private void piedsDePage() throws IOException {
            int total = doc.getNumberOfPages();
            for (int i = 0; i < total; i++) {
                try (PDPageContentStream pied = new PDPageContentStream(doc, doc.getPage(i), AppendMode.APPEND,
                        true, true)) {
                    pied.setStrokingColor(CouleursPdf.BORDURE);
                    pied.setLineWidth(0.75f);
                    pied.moveTo(MARGE, MARGE + 18);
                    pied.lineTo(MARGE + LARGEUR, MARGE + 18);
                    pied.stroke();
                    pied.setNonStrokingColor(CouleursPdf.TEXTE_DISCRET);
                    polices.ecrire(pied, demande.numero() + " – " + demande.emplacementNom(), 7.5f, false, MARGE,
                            MARGE + 5);
                    polices.ecrireADroite(pied, "Page " + (i + 1) + " / " + total, 7.5f, false, MARGE + LARGEUR,
                            MARGE + 5);
                }
            }
        }

        /** Coupe un texte latin trop long avec « … » ; un texte arabe est laissé entier. */
        private String tronquer(String texte, float taille, boolean gras, float largeur) {
            if (texte == null || texte.isBlank() || TexteArabe.contientArabe(texte)) {
                return texte;
            }
            String prepare = polices.prepare(texte, gras);
            return PdfText.lignes(prepare, gras ? polices.grasse() : polices.normale(), taille, largeur, 1).get(0);
        }
    }
}
