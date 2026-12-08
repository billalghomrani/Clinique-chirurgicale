package com.clinique.pharmacie.code;

import static com.clinique.pharmacie.code.BarcodeType.GS1;
import static com.clinique.pharmacie.code.BarcodeType.HIBC;
import static com.clinique.pharmacie.code.BarcodeType.HIBC_SECONDAIRE;
import static com.clinique.pharmacie.code.BarcodeType.INTERNE;
import static com.clinique.pharmacie.code.BarcodeType.INVALIDE;
import static com.clinique.pharmacie.code.BarcodeType.SIMPLE;
import static com.clinique.pharmacie.code.CodeFabricantType.AUTRE;
import static com.clinique.pharmacie.code.CodeFabricantType.GTIN;
import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;

import org.junit.jupiter.api.Test;

class BarcodeDecoderTest {

    @Test
    void interne() {
        var d = BarcodeDecoder.decode("L00000123");
        assertThat(d.type()).isEqualTo(INTERNE);
        assertThat(d.lotIdInterne()).isEqualTo(123L);
    }

    @Test
    void gs1DataMatrixAvecIdentifiant() {
        var d = BarcodeDecoder.decode("]d2010345312000001117271231" + "10ABC123");
        assertThat(d.type()).isEqualTo(GS1);
        assertThat(d.cleProduit()).isEqualTo("03453120000011");
        assertThat(d.typeCle()).isEqualTo(GTIN);
        assertThat(d.datePeremption()).isEqualTo(LocalDate.of(2027, 12, 31));
        assertThat(d.numeroLot()).isEqualTo("ABC123");
        assertThat(d.complet()).isTrue();
    }

    @Test
    void gs1SansIdentifiantAvecSeparateur() {
        var d = BarcodeDecoder.decode("0103453120000011" + "10ABC123\u001D" + "17271231" + "21SN9");
        assertThat(d.type()).isEqualTo(GS1);
        assertThat(d.numeroLot()).isEqualTo("ABC123");
        assertThat(d.numeroSerie()).isEqualTo("SN9");
        assertThat(d.datePeremption()).isEqualTo(LocalDate.of(2027, 12, 31));
    }

    @Test
    void gs1EntreParentheses_jour00() {
        var d = BarcodeDecoder.decode("(01)03453120000011(17)270600(10)L-77");
        assertThat(d.type()).isEqualTo(GS1);
        assertThat(d.datePeremption()).isEqualTo(LocalDate.of(2027, 6, 30));
        assertThat(d.numeroLot()).isEqualTo("L-77");
    }

    @Test
    void gs1GtinInvalide() {
        assertThat(BarcodeDecoder.decode("]C1010345312000001210X").type()).isEqualTo(INVALIDE);
    }

    @Test
    void gs1AiInconnu() {
        var d = BarcodeDecoder.decode("0103453120000011" + "9112345");
        assertThat(d.type()).isEqualTo(GS1);
        assertThat(d.cleProduit()).isEqualTo("03453120000011");
        assertThat(d.complet()).isFalse();
    }

    @Test
    void hibcPrimaire() {
        var d = BarcodeDecoder.decode("+A123BJC5D6E71G");
        assertThat(d.type()).isEqualTo(HIBC);
        assertThat(d.cleProduit()).isEqualTo("A123BJC5D6E71");
        assertThat(d.typeCle()).isEqualTo(CodeFabricantType.HIBC);
        assertThat(d.numeroLot()).isNull();
    }

    @Test
    void hibcConcateneYYMMDD() {
        var d = BarcodeDecoder.decode("+A123BJC5D6E71/$$3271231LOT2024AU");
        assertThat(d.type()).isEqualTo(HIBC);
        assertThat(d.cleProduit()).isEqualTo("A123BJC5D6E71");
        assertThat(d.datePeremption()).isEqualTo(LocalDate.of(2027, 12, 31));
        assertThat(d.numeroLot()).isEqualTo("LOT2024A");
    }

    @Test
    void hibcConcateneMMYY() {
        var d = BarcodeDecoder.decode("+A123BJC5D6E71/$$0628ABC1C");
        assertThat(d.datePeremption()).isEqualTo(LocalDate.of(2028, 6, 30));
        assertThat(d.numeroLot()).isEqualTo("ABC1");
    }

    @Test
    void hibcConcateneJulien() {
        var d = BarcodeDecoder.decode("+A123BJC5D6E71/27032XYZ99");
        assertThat(d.datePeremption()).isEqualTo(LocalDate.of(2027, 2, 1));
        assertThat(d.numeroLot()).isEqualTo("XYZ9");
    }

    @Test
    void hibcLotSeul() {
        var d = BarcodeDecoder.decode("+A123BJC5D6E71/$LOT557");
        assertThat(d.numeroLot()).isEqualTo("LOT55");
        assertThat(d.datePeremption()).isNull();
    }

    @Test
    void hibcSecondaireSeul() {
        var d = BarcodeDecoder.decode("+$$3271231LOT2024AGV");
        assertThat(d.type()).isEqualTo(HIBC_SECONDAIRE);
        assertThat(d.cleProduit()).isNull();
        assertThat(d.numeroLot()).isEqualTo("LOT2024A");
        assertThat(d.datePeremption()).isEqualTo(LocalDate.of(2027, 12, 31));
    }

    @Test
    void hibcMauvaisCaractereControle() {
        assertThat(BarcodeDecoder.decode("+A123BJC5D6E71H").type()).isEqualTo(INVALIDE);
    }

    @Test
    void ean13Normalise() {
        var d = BarcodeDecoder.decode("4006381333931");
        assertThat(d.type()).isEqualTo(SIMPLE);
        assertThat(d.cleProduit()).isEqualTo("04006381333931");
        assertThat(d.typeCle()).isEqualTo(GTIN);
    }

    @Test
    void ean13Invalide() {
        assertThat(BarcodeDecoder.decode("4006381333932").type()).isEqualTo(INVALIDE);
    }

    @Test
    void codeAlphanumeriqueSimple() {
        var d = BarcodeDecoder.decode("REF-99/X");
        assertThat(d.type()).isEqualTo(SIMPLE);
        assertThat(d.typeCle()).isEqualTo(AUTRE);
        assertThat(d.cleProduit()).isEqualTo("REF-99/X");
    }

    @Test
    void espacesEtRetourLigneIgnores() {
        var d = BarcodeDecoder.decode("  L00000007\r\n");
        assertThat(d.type()).isEqualTo(INTERNE);
        assertThat(d.lotIdInterne()).isEqualTo(7L);
        assertThat(d.valeurBrute()).isEqualTo("L00000007");
    }
}
