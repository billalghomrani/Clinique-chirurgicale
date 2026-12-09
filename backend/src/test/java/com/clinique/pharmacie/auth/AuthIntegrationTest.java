package com.clinique.pharmacie.auth;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.cookie;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.clinique.pharmacie.support.IntegrationTest;
import com.clinique.pharmacie.support.TestUsers;
import com.clinique.pharmacie.utilisateur.AppUserRepository;
import com.clinique.pharmacie.utilisateur.Role;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.annotation.DirtiesContext.ClassMode;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

/*
 * Contexte neuf : csrf() de spring-security-test remplace pour de bon le dépôt de jetons CSRF du filtre
 * partagé, si bien qu'après une autre classe de test le cookie XSRF-TOKEN n'est plus posé. Ici on vérifie
 * la vraie configuration de sécurité, telle qu'elle tourne en production.
 */
@IntegrationTest
@DirtiesContext(classMode = ClassMode.BEFORE_CLASS)
class AuthIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;
    @Autowired AppUserRepository repository;

    private static String login(String u, String p) {
        return "{\"username\":\"" + u + "\",\"password\":\"" + p + "\"}";
    }

    @Test
    void loginOkRenvoieMe() throws Exception {
        MvcResult r = mvc.perform(post("/api/auth/login").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(login("admin", "admin-test")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("admin"))
                .andExpect(jsonPath("$.role").value("ADMIN"))
                .andReturn();
        var session = (MockHttpSession) r.getRequest().getSession(false);
        mvc.perform(get("/api/auth/me").session(session))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("admin"));
    }

    @Test
    void loginMauvaisMotDePasse() throws Exception {
        mvc.perform(post("/api/auth/login").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(login("admin", "faux")))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("IDENTIFIANTS_INVALIDES"));
    }

    @Test
    void utilisateurInactifNePeutPasSeConnecter() throws Exception {
        users.details("inactif", Role.PREPARATEUR);
        var u = repository.findByUsername("inactif").orElseThrow();
        u.setActif(false);
        repository.saveAndFlush(u);
        mvc.perform(post("/api/auth/login").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(login("inactif", TestUsers.MOT_DE_PASSE)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("IDENTIFIANTS_INVALIDES"));
    }

    @Test
    void apiSansSessionRenvoie401() throws Exception {
        mvc.perform(get("/api/auth/me")).andExpect(status().isUnauthorized());
    }

    @Test
    void postSansCsrfRefuse() throws Exception {
        mvc.perform(post("/api/auth/logout").with(users.admin())).andExpect(status().isForbidden());
    }

    @Test
    void csrfEndpointPoseCookie() throws Exception {
        mvc.perform(get("/api/auth/csrf"))
                .andExpect(status().isNoContent())
                .andExpect(cookie().exists("XSRF-TOKEN"));
    }
}
