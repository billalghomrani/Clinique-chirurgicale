package com.clinique.pharmacie.etablissement;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.clinique.pharmacie.support.IntegrationTest;
import com.clinique.pharmacie.support.TestUsers;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

@IntegrationTest
class EtablissementIntegrationTest {

    private static final byte[] SIGNATURE_PNG = {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n'};

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;

    private static String corps(String nomAr, String adresse) {
        return """
                {"nomFr":"Etablissement Hospitalier Rose des Sables","nomAr":"%s","nomCourt":"Rose des Sables",
                 "activite":"Médico-Chirurgicale – Gynéco-Obstétrique","adresse":"%s",
                 "telephones":"020 774 329","email":"cliniquerosedessables@gmail.com",
                 "registreCommerce":"19/B/0923824-00/03","nif":"001903092382429","nis":"001903019002750",
                 "article":"03011261291","rib":"00100301030000110903"}""".formatted(nomAr, adresse);
    }

    private ResultActions modifier(RequestPostProcessor qui, String json) throws Exception {
        return mvc.perform(put("/api/etablissement").with(qui).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private ResultActions envoyerLogo(byte[] contenu) throws Exception {
        return mvc.perform(multipart(HttpMethod.PUT, "/api/etablissement/logo")
                .file(new MockMultipartFile("fichier", "logo.png", "image/png", contenu))
                .with(users.admin()).with(csrf()));
    }

    private static byte[] png(int largeur, int hauteur) throws Exception {
        BufferedImage image = new BufferedImage(largeur, hauteur, BufferedImage.TYPE_INT_ARGB);
        var g = image.createGraphics();
        g.setColor(java.awt.Color.BLUE);
        g.fillOval(0, 0, largeur, hauteur);
        g.dispose();
        var sortie = new ByteArrayOutputStream();
        ImageIO.write(image, "png", sortie);
        return sortie.toByteArray();
    }

    @Test
    void lectureSansConnexion() throws Exception {
        mvc.perform(get("/api/etablissement"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nomCourt").value("Rose des Sables"))
                .andExpect(jsonPath("$.nomAr").value("المؤسسة الاستشفائية وردة الرمال"))
                .andExpect(jsonPath("$.nif").value("001903092382429"))
                .andExpect(jsonPath("$.logoVersion").value(0));
    }

    @Test
    void logoParDefautSansConnexion() throws Exception {
        byte[] logo = mvc.perform(get("/api/etablissement/logo"))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.IMAGE_PNG))
                .andReturn().getResponse().getContentAsByteArray();
        assertThat(Arrays.copyOf(logo, 8)).isEqualTo(SIGNATURE_PNG);
    }

    @Test
    void adminModifie() throws Exception {
        modifier(users.admin(), corps("المؤسسة الاستشفائية وردة الرمال", "Cité El Wiam, Laghouat 03000"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.adresse").value("Cité El Wiam, Laghouat 03000"));
        mvc.perform(get("/api/etablissement"))
                .andExpect(jsonPath("$.adresse").value("Cité El Wiam, Laghouat 03000"));
    }

    @Test
    void pharmacienNePeutPasModifier() throws Exception {
        modifier(users.pharmacien(), corps("المؤسسة", "Laghouat")).andExpect(status().isForbidden());
    }

    @Test
    void nomArabeObligatoire() throws Exception {
        modifier(users.admin(), corps(" ", "Laghouat"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION"));
    }

    @Test
    void logoRedimensionne() throws Exception {
        envoyerLogo(png(2000, 1000))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.logoVersion").value(1));
        byte[] logo = mvc.perform(get("/api/etablissement/logo"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsByteArray();
        BufferedImage image = ImageIO.read(new ByteArrayInputStream(logo));
        assertThat(image.getWidth()).isEqualTo(600);
        assertThat(image.getHeight()).isEqualTo(300);
    }

    @Test
    void logoInvalide() throws Exception {
        envoyerLogo("pas une image".getBytes(StandardCharsets.UTF_8))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("LOGO_INVALIDE"));
    }
}
