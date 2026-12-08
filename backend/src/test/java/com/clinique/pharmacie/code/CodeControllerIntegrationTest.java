package com.clinique.pharmacie.code;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;

import com.clinique.pharmacie.support.Fixtures;
import com.clinique.pharmacie.support.IntegrationTest;
import com.clinique.pharmacie.support.TestUsers;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

@IntegrationTest
class CodeControllerIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;
    @Autowired Fixtures f;

    private ResultActions decoder(String valeur) throws Exception {
        return mvc.perform(get("/api/codes/decoder").param("valeur", valeur).with(users.preparateur()))
                .andExpect(status().isOk());
    }

    @Test
    void decodeInterneResoutLot() throws Exception {
        long p = f.produit("P00001", "Compresse", 100, 0, "1.00");
        long lot = f.lot(p, "AB1", LocalDate.of(2027, 6, 30), "1.0000");
        decoder("L%08d".formatted(lot))
                .andExpect(jsonPath("$.type").value("INTERNE"))
                .andExpect(jsonPath("$.lotId").value(lot))
                .andExpect(jsonPath("$.produit.id").value(p))
                .andExpect(jsonPath("$.produit.unitesParBoite").value(100))
                .andExpect(jsonPath("$.numeroLot").value("AB1"))
                .andExpect(jsonPath("$.datePeremption").value("2027-06-30"));
    }

    @Test
    void decodeGs1ProduitConnuLotInconnu() throws Exception {
        long p = f.produitAvecCode("P00001", "Seringue 5 ml", 100, "03453120000011");
        decoder("]d2010345312000001117271231" + "10ABC123")
                .andExpect(jsonPath("$.type").value("GS1"))
                .andExpect(jsonPath("$.produit.id").value(p))
                .andExpect(jsonPath("$.lotId").doesNotExist())
                .andExpect(jsonPath("$.numeroLot").value("ABC123"))
                .andExpect(jsonPath("$.datePeremption").value("2027-12-31"));
    }

    @Test
    void decodeGs1LotConnu() throws Exception {
        long p = f.produitAvecCode("P00001", "Seringue 5 ml", 100, "03453120000011");
        long lot = f.lot(p, "ABC123", LocalDate.of(2027, 12, 31), "1.0000");
        decoder("]d2010345312000001117271231" + "10abc123")
                .andExpect(jsonPath("$.lotId").value(lot))
                .andExpect(jsonPath("$.numeroLot").value("ABC123"));
    }

    @Test
    void decodeCodeInconnu() throws Exception {
        decoder("4006381333931")
                .andExpect(jsonPath("$.type").value("SIMPLE"))
                .andExpect(jsonPath("$.cleProduit").value("04006381333931"))
                .andExpect(jsonPath("$.produit").doesNotExist());
    }

    @Test
    void decodeInterneInexistant() throws Exception {
        decoder("L99999999").andExpect(jsonPath("$.type").value("INVALIDE"));
    }
}
