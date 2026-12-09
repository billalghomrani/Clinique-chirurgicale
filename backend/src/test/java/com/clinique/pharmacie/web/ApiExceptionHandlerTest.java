package com.clinique.pharmacie.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.clinique.pharmacie.common.BusinessException;
import com.clinique.pharmacie.support.IntegrationTest;
import com.clinique.pharmacie.support.TestUsers;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MaxUploadSizeExceededException;

@IntegrationTest
@Import(ApiExceptionHandlerTest.ErreursController.class)
class ApiExceptionHandlerTest {

    @RestController
    static class ErreursController {
        @GetMapping("/api/test/metier")
        String metier() {
            throw new BusinessException(HttpStatus.CONFLICT, "X_CODE", "msg");
        }

        @GetMapping("/api/test/inattendue")
        String inattendue() {
            throw new RuntimeException("SQL secret");
        }

        @GetMapping("/api/test/fichier-trop-grand")
        String fichierTropGrand() {
            throw new MaxUploadSizeExceededException(10);
        }
    }

    @Test
    void fichierTropGrandDevient413AvecCode() throws Exception {
        mvc.perform(get("/api/test/fichier-trop-grand").with(users.admin()))
                .andExpect(status().isPayloadTooLarge())
                .andExpect(jsonPath("$.code").value("FICHIER_TROP_GRAND"));
    }

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;

    @Test
    void exceptionMetierDevientProblemDetailAvecCode() throws Exception {
        mvc.perform(get("/api/test/metier").with(users.admin()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("X_CODE"))
                .andExpect(jsonPath("$.detail").value("msg"));
    }

    @Test
    void exceptionInattendueNeFuitPas() throws Exception {
        String body = mvc.perform(get("/api/test/inattendue").with(users.admin()))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.code").value("ERREUR_INTERNE"))
                .andReturn().getResponse().getContentAsString();
        assertThat(body).doesNotContain("SQL secret");
    }
}
