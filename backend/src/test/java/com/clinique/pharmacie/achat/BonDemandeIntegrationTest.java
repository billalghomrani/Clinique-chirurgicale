package com.clinique.pharmacie.achat;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.clinique.pharmacie.support.Fixtures;
import com.clinique.pharmacie.support.IntegrationTest;
import com.clinique.pharmacie.support.TestUsers;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

@IntegrationTest
class BonDemandeIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;
    @Autowired Fixtures f;

    long compresse;
    long gants;
    long mediplus;

    @BeforeEach
    void donnees() {
        compresse = f.produit("P-BON1", "Compresse stérile", 20, 0, "5.00");
        gants = f.produit("P-BON2", "Gants stériles", 100, 0, "1.00");
        mediplus = f.fournisseur("MediPlus");
    }

    private static String corps(String numero, String date, Long fournisseurId, String lignes) {
        return """
                {"numero":"%s","dateBon":"%s","fournisseurId":%s,"note":null,"lignes":[%s]}"""
                .formatted(numero, date, fournisseurId, lignes);
    }

    private static String ligne(long produitId, String mode, int quantite) {
        return "{\"produitId\":%d,\"mode\":\"%s\",\"quantite\":%d}".formatted(produitId, mode, quantite);
    }

    private ResultActions creer(RequestPostProcessor qui, String json) throws Exception {
        return mvc.perform(post("/api/bons-demande").with(qui).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private long creerBrouillon(String numero, String lignes) throws Exception {
        String body = creer(users.pharmacien(), corps(numero, "2026-12-08", null, lignes))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return ((Number) JsonPath.read(body, "$.id")).longValue();
    }

    private ResultActions action(long id, String verbe) throws Exception {
        return mvc.perform(post("/api/bons-demande/" + id + "/" + verbe).with(users.pharmacien()).with(csrf()));
    }

    private ResultActions choisir(long id, long fournisseurId) throws Exception {
        return mvc.perform(put("/api/bons-demande/" + id + "/fournisseur").with(users.pharmacien()).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content("{\"fournisseurId\":" + fournisseurId + "}"));
    }

    @Test
    void creerBrouillon() throws Exception {
        creer(users.pharmacien(), corps(" bc-046-2026 ", "2026-12-08", null, ligne(compresse, "BOITE", 10)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.numero").value("BC-046-2026"))
                .andExpect(jsonPath("$.statut").value("BROUILLON"))
                .andExpect(jsonPath("$.fournisseurId").doesNotExist())
                .andExpect(jsonPath("$.creePar").value("Test pharmacien"))
                .andExpect(jsonPath("$.lignes[0].produitNom").value("Compresse stérile"))
                .andExpect(jsonPath("$.lignes[0].mode").value("BOITE"))
                .andExpect(jsonPath("$.lignes[0].quantite").value(10))
                .andExpect(jsonPath("$.lignes[0].quantiteUnites").value(200))
                .andExpect(jsonPath("$.lignes[0].recuUnites").value(0))
                .andExpect(jsonPath("$.lignes[0].resteUnites").value(200));
    }

    @Test
    void numeroDejaUtiliseQuelleQueSoitLaCasse() throws Exception {
        creerBrouillon("BC-046-2026", ligne(compresse, "BOITE", 1));
        creer(users.pharmacien(), corps("bc-046-2026", "2026-12-08", null, ligne(gants, "BOITE", 1)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("BON_NUMERO_EXISTE"));
    }

    @Test
    void dateFutureRefusee() throws Exception {
        creer(users.pharmacien(), corps("BC-047-2026", "2026-12-09", null, ligne(compresse, "BOITE", 1)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("DATE_BON_FUTURE"));
    }

    @Test
    void memeProduitDeuxFois() throws Exception {
        creer(users.pharmacien(), corps("BC-048-2026", "2026-12-08", null,
                ligne(compresse, "BOITE", 1) + "," + ligne(compresse, "UNITE", 5)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("LIGNES_EN_DOUBLE"));
    }

    @Test
    void produitInactifRefuse() throws Exception {
        f.desactiverProduit(gants);
        creer(users.pharmacien(), corps("BC-049-2026", "2026-12-08", null, ligne(gants, "BOITE", 1)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PRODUIT_INACTIF"));
    }

    @Test
    void modifierRemplaceLesLignes() throws Exception {
        long id = creerBrouillon("BC-050-2026", ligne(compresse, "BOITE", 10));
        mvc.perform(put("/api/bons-demande/" + id).with(users.pharmacien()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(corps("BC-050-2026", "2026-12-08", null, ligne(gants, "UNITE", 50))))
                .andExpect(status().isOk());
        mvc.perform(get("/api/bons-demande/" + id).with(users.consultation()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lignes.length()").value(1))
                .andExpect(jsonPath("$.lignes[0].produitNom").value("Gants stériles"))
                .andExpect(jsonPath("$.lignes[0].quantiteUnites").value(50));
    }

    @Test
    void envoyerSansFournisseur() throws Exception {
        long id = creerBrouillon("BC-051-2026", ligne(compresse, "BOITE", 1));
        action(id, "envoyer").andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("BON_SANS_FOURNISSEUR"));
    }

    @Test
    void envoyerSansLigne() throws Exception {
        long id = creerBrouillon("BC-052-2026", "");
        choisir(id, mediplus).andExpect(status().isOk());
        action(id, "envoyer").andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("BON_SANS_LIGNE"));
    }

    @Test
    void choisirFournisseurPuisEnvoyer() throws Exception {
        long id = creerBrouillon("BC-053-2026", ligne(compresse, "BOITE", 3));
        choisir(id, mediplus).andExpect(status().isOk())
                .andExpect(jsonPath("$.fournisseurNom").value("MediPlus"));
        action(id, "envoyer").andExpect(status().isOk())
                .andExpect(jsonPath("$.statut").value("ENVOYE"))
                .andExpect(jsonPath("$.dateEnvoi").value("2026-12-08"));
        mvc.perform(put("/api/bons-demande/" + id).with(users.pharmacien()).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(corps("BC-053-2026", "2026-12-08", mediplus, ligne(gants, "BOITE", 1))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("BON_NON_MODIFIABLE"));
        choisir(id, mediplus).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("BON_NON_MODIFIABLE"));
    }

    @Test
    void envoyerAvecFournisseurInactif() throws Exception {
        long id = creerBrouillon("BC-054-2026", ligne(compresse, "BOITE", 3));
        choisir(id, mediplus).andExpect(status().isOk());
        f.desactiverFournisseur(mediplus);
        action(id, "envoyer").andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("FOURNISSEUR_INACTIF"));
    }

    @Test
    void annulerUnBonEnvoye() throws Exception {
        long id = creerBrouillon("BC-055-2026", ligne(compresse, "BOITE", 3));
        choisir(id, mediplus);
        action(id, "envoyer").andExpect(status().isOk());
        action(id, "annuler").andExpect(status().isOk())
                .andExpect(jsonPath("$.statut").value("ANNULE"));
        action(id, "annuler").andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("BON_NON_ANNULABLE"));
    }

    @Test
    void cloturerRefuseHorsReceptionPartielle() throws Exception {
        long id = creerBrouillon("BC-056-2026", ligne(compresse, "BOITE", 3));
        choisir(id, mediplus);
        action(id, "envoyer");
        action(id, "cloturer").andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("BON_NON_CLOTURABLE"));
    }

    private ResultActions modifier(long id, String json) throws Exception {
        return mvc.perform(put("/api/bons-demande/" + id).with(users.pharmacien()).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }

    @Test
    void brouillonGardeSonFournisseurDesactive() throws Exception {
        long id = creerBrouillon("BC-058-2026", ligne(compresse, "BOITE", 3));
        choisir(id, mediplus).andExpect(status().isOk());
        f.desactiverFournisseur(mediplus);
        modifier(id, corps("BC-058-2026", "2026-12-08", mediplus, ligne(compresse, "BOITE", 4)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fournisseurId").value(mediplus))
                .andExpect(jsonPath("$.lignes[0].quantite").value(4));
    }

    @Test
    void brouillonRefuseUnNouveauFournisseurDesactive() throws Exception {
        long id = creerBrouillon("BC-059-2026", ligne(compresse, "BOITE", 3));
        long inactif = f.fournisseur("Ancien grossiste");
        f.desactiverFournisseur(inactif);
        modifier(id, corps("BC-059-2026", "2026-12-08", inactif, ligne(compresse, "BOITE", 3)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("FOURNISSEUR_INACTIF"));
    }

    @Test
    void bonInconnu() throws Exception {
        mvc.perform(get("/api/bons-demande/999999").with(users.consultation()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("BON_INTROUVABLE"));
    }

    @Test
    void listeFiltree() throws Exception {
        long envoye = creerBrouillon("BC-046-2026", ligne(compresse, "BOITE", 3));
        choisir(envoye, mediplus);
        action(envoye, "envoyer");
        creerBrouillon("BC-057-2026", ligne(gants, "BOITE", 1));

        mvc.perform(get("/api/bons-demande").param("statut", "ENVOYE", "RECU_PARTIEL")
                        .param("fournisseurId", String.valueOf(mediplus)).with(users.preparateur()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.content[0].numero").value("BC-046-2026"))
                .andExpect(jsonPath("$.content[0].fournisseurNom").value("MediPlus"))
                .andExpect(jsonPath("$.content[0].statut").value("ENVOYE"))
                .andExpect(jsonPath("$.content[0].nombreLignes").value(1));
        mvc.perform(get("/api/bons-demande").param("q", "057").with(users.consultation()))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.content[0].numero").value("BC-057-2026"));
        mvc.perform(get("/api/bons-demande").with(users.consultation()))
                .andExpect(jsonPath("$.total").value(2));
    }

    @Test
    void preparateurNePeutPasCreer() throws Exception {
        creer(users.preparateur(), corps("BC-058-2026", "2026-12-08", null, ligne(compresse, "BOITE", 1)))
                .andExpect(status().isForbidden());
    }
}
