package com.clinique.pharmacie.etiquette;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import com.clinique.pharmacie.common.BusinessException;
import com.clinique.pharmacie.common.NotFoundException;
import com.clinique.pharmacie.document.PdfText;
import com.clinique.pharmacie.stock.Lot;
import com.clinique.pharmacie.stock.LotRepository;
import com.google.zxing.oned.Code128Writer;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * Étiquettes internes de lot : nom du produit, code produit, lot, péremption et code-barres Code 128
 * du code interne « L » + identifiant du lot sur 8 chiffres.
 */
@Service
public class EtiquetteService {

    static final int MAX_ETIQUETTES = 2000;
    static final float MM = 72f / 25.4f;
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final int ZONE_CALME_MODULES = 10;

    private final LotRepository lots;
    private final EtiquettesProperties proprietes;

    EtiquetteService(LotRepository lots, EtiquettesProperties proprietes) {
        this.lots = lots;
        this.proprietes = proprietes;
    }

    public static String codeInterne(long lotId) {
        return "L%08d".formatted(lotId);
    }

    /** Ce qui est imprimé sur une étiquette, lu en base avant d'écrire le PDF. */
    private record Contenu(String nom, String codeProduit, String numeroLot, LocalDate peremption, String code) {
    }

    public byte[] genererPdf(List<EtiquetteItem> items, EtiquetteFormat format) {
        long total = 0;
        for (EtiquetteItem item : items) {
            if (item.nombre() < 1) {
                throw nombreInvalide();
            }
            total += item.nombre();
        }
        if (total < 1 || total > MAX_ETIQUETTES) {
            throw nombreInvalide();
        }
        Map<Long, Lot> parId = lots.findAllWithProduitByIdIn(items.stream().map(EtiquetteItem::lotId).toList())
                .stream().collect(Collectors.toMap(Lot::getId, Function.identity()));
        List<Contenu> etiquettes = new ArrayList<>();
        for (EtiquetteItem item : items) {
            Lot lot = parId.get(item.lotId());
            if (lot == null) {
                throw new NotFoundException("LOT_INTROUVABLE", "Lot introuvable : " + item.lotId());
            }
            Contenu c = new Contenu(lot.getProduit().getNom(), lot.getProduit().getCode(), lot.getNumero(),
                    lot.getDatePeremption(), codeInterne(lot.getId()));
            for (int i = 0; i < item.nombre(); i++) {
                etiquettes.add(c);
            }
        }
        try {
            return format == EtiquetteFormat.A4 ? planchesA4(etiquettes) : rouleau(etiquettes);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static BusinessException nombreInvalide() {
        return new BusinessException(HttpStatus.BAD_REQUEST, "NOMBRE_ETIQUETTES_INVALIDE",
                "Le nombre d'étiquettes doit être compris entre 1 et " + MAX_ETIQUETTES);
    }

    private byte[] rouleau(List<Contenu> etiquettes) throws IOException {
        var t = proprietes.thermique();
        PDRectangle taille = new PDRectangle((float) (t.largeurMm() * MM), (float) (t.hauteurMm() * MM));
        try (PDDocument doc = new PDDocument()) {
            Polices polices = new Polices();
            for (Contenu c : etiquettes) {
                PDPage page = new PDPage(taille);
                doc.addPage(page);
                try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                    dessiner(cs, polices, c, 0, 0, taille.getWidth(), taille.getHeight());
                }
            }
            return enregistrer(doc);
        }
    }

    private byte[] planchesA4(List<Contenu> etiquettes) throws IOException {
        int colonnes = proprietes.a4().colonnes();
        int lignes = proprietes.a4().lignes();
        float largeur = PDRectangle.A4.getWidth() / colonnes;
        float hauteur = PDRectangle.A4.getHeight() / lignes;
        int parPage = colonnes * lignes;
        try (PDDocument doc = new PDDocument()) {
            Polices polices = new Polices();
            for (int debut = 0; debut < etiquettes.size(); debut += parPage) {
                PDPage page = new PDPage(PDRectangle.A4);
                doc.addPage(page);
                try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                    for (int i = debut; i < Math.min(debut + parPage, etiquettes.size()); i++) {
                        int rang = i - debut;
                        float x = (rang % colonnes) * largeur;
                        float y = PDRectangle.A4.getHeight() - (rang / colonnes + 1) * hauteur;
                        dessiner(cs, polices, etiquettes.get(i), x, y, largeur, hauteur);
                    }
                }
            }
            return enregistrer(doc);
        }
    }

    private static byte[] enregistrer(PDDocument doc) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        doc.save(out);
        return out.toByteArray();
    }

    private static final class Polices {
        final PDFont normale = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
        final PDFont grasse = new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD);
    }

    /** Dessine une étiquette dans le rectangle (x, y, largeur, hauteur), origine en bas à gauche. */
    private static void dessiner(PDPageContentStream cs, Polices p, Contenu c, float x, float y, float largeur,
            float hauteur) throws IOException {
        float marge = 2 * MM;
        float utile = largeur - 2 * marge;
        float tailleNom = 7;
        float tailleTexte = 6;
        float haut = y + hauteur - marge;

        float ligne = haut - tailleNom;
        for (String l : PdfText.lignes(PdfText.sanitize(c.nom(), p.grasse), p.grasse, tailleNom, utile, 2)) {
            texte(cs, p.grasse, tailleNom, x + marge, ligne, l);
            ligne -= tailleNom + 1;
        }
        ligne = haut - 2 * (tailleNom + 1) - tailleTexte;
        texte(cs, p.normale, tailleTexte, x + marge, ligne,
                PdfText.sanitize("Code : " + c.codeProduit(), p.normale));
        ligne -= tailleTexte + 1.5f;
        texte(cs, p.normale, tailleTexte, x + marge, ligne,
                PdfText.sanitize("Lot : " + c.numeroLot() + "   Pér. : " + DATE.format(c.peremption()), p.normale));

        float basTexteCode = y + marge;
        float basBarres = basTexteCode + tailleTexte + 1.5f;
        float hautBarres = ligne - 3;
        barres(cs, c.code(), x + marge, basBarres, utile, hautBarres - basBarres);
        float largeurCode = PdfText.largeur(c.code(), p.normale, tailleTexte);
        texte(cs, p.normale, tailleTexte, x + (largeur - largeurCode) / 2, basTexteCode, c.code());
    }

    private static void texte(PDPageContentStream cs, PDFont font, float taille, float x, float y, String s)
            throws IOException {
        cs.beginText();
        cs.setFont(font, taille);
        cs.newLineAtOffset(x, y);
        cs.showText(s);
        cs.endText();
    }

    /** Code 128 en rectangles vectoriels, centré, avec une zone calme de 10 modules de chaque côté. */
    private static void barres(PDPageContentStream cs, String code, float x, float y, float largeur, float hauteur)
            throws IOException {
        boolean[] modules = new Code128Writer().encode(code);
        int totalModules = modules.length + 2 * ZONE_CALME_MODULES;
        float module = Math.min(largeur / totalModules, 2.5f);
        float debut = x + (largeur - modules.length * module) / 2;
        int i = 0;
        while (i < modules.length) {
            if (!modules[i]) {
                i++;
                continue;
            }
            int fin = i;
            while (fin < modules.length && modules[fin]) {
                fin++;
            }
            cs.addRect(debut + i * module, y, (fin - i) * module, hauteur);
            i = fin;
        }
        cs.fill();
    }
}
