package com.clinique.pharmacie.achat;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.clinique.pharmacie.achat.BonDemandeDtos.BonRequest;
import com.clinique.pharmacie.achat.BonDemandeDtos.LigneBonRequest;
import com.clinique.pharmacie.fournisseur.TarifService;
import com.clinique.pharmacie.produit.ProduitDtos.ProduitRequest;
import com.clinique.pharmacie.produit.ProduitService;
import com.clinique.pharmacie.reception.CodeSource;
import com.clinique.pharmacie.reception.ModeQuantite;
import com.clinique.pharmacie.reception.ReceptionDtos.CreerReceptionRequest;
import com.clinique.pharmacie.reception.ReceptionDtos.LigneRequest;
import com.clinique.pharmacie.reception.ReceptionService;
import com.clinique.pharmacie.support.Fixtures;
import com.clinique.pharmacie.support.IntegrationTest;
import com.clinique.pharmacie.support.TestUsers;
import java.io.IOException;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDResources;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

@IntegrationTest
class BonDemandePdfIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;
    @Autowired Fixtures f;
    @Autowired BonDemandeService bons;
    @Autowired ProduitService produits;
    @Autowired TarifService tarifs;
    @Autowired ReceptionService receptions;
    @Autowired JdbcClient jdbc;

    long compresse;
    long mediplus;

    @BeforeEach
    void donnees() {
        compresse = produits.creer(new ProduitRequest("P-PDF1", "Compresse stérile", f.categorie("Consommable"),
                "10x10 cm", "pièce", 10, 0, new BigDecimal("1234.56"), new BigDecimal("1234.56"), null, null)).id();
        mediplus = f.fournisseur("MediPlus");
    }

    private long brouillon(String numero, Long fournisseurId, List<LigneBonRequest> lignes) {
        return bons.creer(new BonRequest(numero, LocalDate.of(2026, 12, 8), fournisseurId, null, lignes),
                f.utilisateur()).id();
    }

    private long envoye(String numero, Long fournisseurId, List<LigneBonRequest> lignes) {
        long id = brouillon(numero, fournisseurId, lignes);
        bons.envoyer(id);
        return id;
    }

    private static List<LigneBonRequest> dixBoites(long produit) {
        return List.of(new LigneBonRequest(produit, ModeQuantite.BOITE, 10));
    }

    private ResultActions pdf(long bonId) throws Exception {
        return mvc.perform(get("/api/bons-demande/" + bonId + "/pdf").with(users.consultation()));
    }

    private byte[] octets(long bonId) throws Exception {
        return pdf(bonId).andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
    }

    private static String texte(byte[] pdf) throws IOException {
        try (PDDocument doc = Loader.loadPDF(pdf)) {
            return new PDFTextStripper().getText(doc);
        }
    }

    @Test
    void contenuDuBon() throws Exception {
        long bon = envoye("BC-046-2026", mediplus, dixBoites(compresse));
        pdf(bon).andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF))
                .andExpect(header().string("Content-Disposition", containsString("inline")))
                .andExpect(header().string("Content-Disposition", containsString("filename=\"BC-046-2026.pdf\"")));
        String t = texte(octets(bon));
        assertThat(t).contains("Bon de Demande", "Numéro : BC-046-2026", "Date : 08/12/2026", "Fournisseur :",
                "MediPlus", "Compresse stérile", "10x10 cm", "10 boîtes", "NIF : 001903092382429", "Désignations",
                "PU HT", "Total TTC", "Arrêté le présent bon à la somme de :", "Direction Commerciale",
                "Page 1 / 1");
        assertThat(t).doesNotContain("APERÇU");
    }

    @Test
    void aucunPrixImprime() throws Exception {
        tarifs.enregistrer(mediplus, compresse, new BigDecimal("999.99"));
        receptions.creer(new CreerReceptionRequest(mediplus, null, LocalDate.of(2026, 12, 1),
                List.of(new LigneRequest(compresse, "L-PRIX", LocalDate.of(2028, 1, 31), ModeQuantite.BOITE, 1,
                        new BigDecimal("1111.11"), CodeSource.GS1_AVEC_LOT)), null), f.utilisateur());
        String t = texte(octets(envoye("BC-047-2026", mediplus, dixBoites(compresse))));
        assertThat(t).doesNotContain("1234", "1 234", "999", "1111", "1 111", "DA", "DZD");
    }

    @Test
    void enTeteRepeteSurChaquePage() throws Exception {
        List<LigneBonRequest> lignes = new ArrayList<>();
        for (int i = 1; i <= 40; i++) {
            long p = f.produit("P-LONG-" + i, "Produit numéro " + i, 10, 0, "1.00");
            lignes.add(new LigneBonRequest(p, ModeQuantite.BOITE, i));
        }
        byte[] pdf = octets(envoye("BC-048-2026", mediplus, lignes));
        try (PDDocument doc = Loader.loadPDF(pdf)) {
            int pages = doc.getNumberOfPages();
            assertThat(pages).isGreaterThanOrEqualTo(2);
            for (int i = 1; i <= pages; i++) {
                PDFTextStripper stripper = new PDFTextStripper();
                stripper.setStartPage(i);
                stripper.setEndPage(i);
                String page = stripper.getText(doc);
                assertThat(page).as("page %d", i).contains("Désignations", "Rose des Sables",
                        "Page " + i + " / " + pages);
            }
            String tout = new PDFTextStripper().getText(doc);
            assertThat(tout).contains("Produit numéro 1 1 boîte", "Produit numéro 40 40 boîtes",
                    "Direction Commerciale");
        }
    }

    @Test
    void apercuSurBrouillon() throws Exception {
        long bon = brouillon("BC-049-2026", mediplus, dixBoites(compresse));
        assertThat(texte(octets(bon)).replaceAll("\\s+", "")).contains("APERÇU");
        bons.envoyer(bon);
        assertThat(texte(octets(bon)).replaceAll("\\s+", "")).doesNotContain("APERÇU");
    }

    @Test
    void refus() throws Exception {
        pdf(brouillon("BC-050-2026", null, dixBoites(compresse)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("BON_SANS_FOURNISSEUR"));
        long annule = brouillon("BC-051-2026", mediplus, dixBoites(compresse));
        bons.annuler(annule);
        pdf(annule).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("BON_ANNULE"));
    }

    /** Le nom arabe de l'établissement est remplacé : seule la police du fournisseur peut amener Amiri. */
    @Test
    void fournisseurAuNomArabe() throws Exception {
        jdbc.sql("update etablissement set nom_ar = 'Rose des Sables', activite = 'Chirurgie' where id = 1").update();
        long chifa = f.fournisseur("مؤسسة الشفاء");
        byte[] pdf = octets(envoye("BC-052-2026", chifa, dixBoites(compresse)));
        try (PDDocument doc = Loader.loadPDF(pdf)) {
            PDResources ressources = doc.getPage(0).getResources();
            List<String> polices = new ArrayList<>();
            for (COSName nom : ressources.getFontNames()) {
                polices.add(ressources.getFont(nom).getName());
            }
            assertThat(polices).anyMatch(nom -> nom.contains("Amiri"));
        }
    }
}
