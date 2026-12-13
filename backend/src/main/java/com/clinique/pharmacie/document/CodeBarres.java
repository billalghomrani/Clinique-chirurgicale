package com.clinique.pharmacie.document;

import java.io.IOException;

import com.google.zxing.oned.Code128Writer;
import org.apache.pdfbox.pdmodel.PDPageContentStream;

/** Code-barres Code 128 dessiné en rectangles vectoriels (étiquettes de lot, bon de transfert). */
public final class CodeBarres {

    /** Zone calme laissée de chaque côté, en modules : les lecteurs en ont besoin pour trouver le code. */
    private static final int ZONE_CALME_MODULES = 10;

    private CodeBarres() {
    }

    /**
     * Dessine {@code code} centré dans le rectangle ({@code x}, {@code y}, {@code largeur}, {@code hauteur}),
     * avec la couleur de remplissage déjà choisie sur {@code cs}.
     */
    public static void dessiner(PDPageContentStream cs, String code, float x, float y, float largeur, float hauteur)
            throws IOException {
        dessiner(cs, code, x, y, largeur, hauteur, Float.MAX_VALUE);
    }

    /** Idem, avec des barres d'au plus {@code longueurMax} de long (zones calmes non comprises). */
    public static void dessiner(PDPageContentStream cs, String code, float x, float y, float largeur, float hauteur,
            float longueurMax) throws IOException {
        boolean[] modules = new Code128Writer().encode(code);
        int totalModules = modules.length + 2 * ZONE_CALME_MODULES;
        float module = Math.min(Math.min(largeur / totalModules, longueurMax / modules.length), 2.5f);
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
