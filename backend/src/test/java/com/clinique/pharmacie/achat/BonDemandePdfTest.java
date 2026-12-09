package com.clinique.pharmacie.achat;

import static org.assertj.core.api.Assertions.assertThat;

import com.clinique.pharmacie.reception.ModeQuantite;
import org.junit.jupiter.api.Test;

class BonDemandePdfTest {

    @Test
    void quantites() {
        assertThat(BonDemandePdf.quantite(1, ModeQuantite.BOITE, "pièce")).isEqualTo("1 boîte");
        assertThat(BonDemandePdf.quantite(10, ModeQuantite.BOITE, "pièce")).isEqualTo("10 boîtes");
        assertThat(BonDemandePdf.quantite(5, ModeQuantite.UNITE, "pièce")).isEqualTo("5 pièces");
        assertThat(BonDemandePdf.quantite(1, ModeQuantite.UNITE, "comprimé")).isEqualTo("1 comprimé");
        assertThat(BonDemandePdf.quantite(2, ModeQuantite.UNITE, "ml")).isEqualTo("2 ml");
        assertThat(BonDemandePdf.quantite(3, ModeQuantite.UNITE, "flacons")).isEqualTo("3 flacons");
    }
}
