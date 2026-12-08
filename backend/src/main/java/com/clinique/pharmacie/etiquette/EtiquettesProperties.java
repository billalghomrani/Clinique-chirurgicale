package com.clinique.pharmacie.etiquette;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Dimensions des étiquettes (application.yml, section {@code app.etiquettes}).
 *
 * @param thermique taille d'une étiquette de rouleau, en millimètres
 * @param a4        découpage d'une planche A4 (sans marge de page)
 */
@ConfigurationProperties("app.etiquettes")
public record EtiquettesProperties(Thermique thermique, A4 a4) {

    public record Thermique(double largeurMm, double hauteurMm) {
    }

    public record A4(int colonnes, int lignes) {
    }
}
