package com.clinique.pharmacie.utilisateur;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;

import com.clinique.pharmacie.stock.MouvementCommand;
import com.clinique.pharmacie.stock.MouvementType;
import com.clinique.pharmacie.stock.StockService;
import com.clinique.pharmacie.structure.EmplacementRepository;
import com.clinique.pharmacie.support.Fixtures;
import com.clinique.pharmacie.support.IntegrationTest;
import com.clinique.pharmacie.support.TestUsers;
import com.clinique.pharmacie.utilisateur.UtilisateurDtos.CreerUtilisateurRequest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

/** Un compte de pharmacie satellite ne voit que sa pharmacie (conception §2 et §10). */
@IntegrationTest
class SatelliteAccesIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;
    @Autowired Fixtures f;
    @Autowired UtilisateurService utilisateurs;
    @Autowired EmplacementRepository emplacements;
    @Autowired StockService stock;

    @Test
    void meDonneLaPharmacie() throws Exception {
        long sat = f.satellite("Chirurgie", "Bloc 1");
        utilisateurs.creer(new CreerUtilisateurRequest("bloc1", "Bloc 1", Role.SATELLITE, "bloc1-2026", sat));
        mvc.perform(post("/api/auth/login").with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"bloc1\",\"password\":\"bloc1-2026\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("SATELLITE"))
                .andExpect(jsonPath("$.emplacementId").value(sat))
                .andExpect(jsonPath("$.emplacementNom").value("Chirurgie – Bloc 1"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"/api/stock", "/api/mouvements", "/api/receptions", "/api/bons-demande",
            "/api/fournisseurs", "/api/produits", "/api/utilisateurs", "/api/services", "/api/emplacements"})
    void satelliteNAccedePasAuxEcransCentraux(String chemin) throws Exception {
        long sat = f.satellite("Chirurgie", "Bloc 1");
        mvc.perform(get(chemin).with(users.satellite(sat)))
                .andExpect(status().isForbidden());
    }

    @Test
    void satelliteDecodeUnCode() throws Exception {
        long sat = f.satellite("Chirurgie", "Bloc 1");
        mvc.perform(get("/api/codes/decoder").param("valeur", "L00000001").with(users.satellite(sat)))
                .andExpect(status().isOk());
    }

    @Test
    void transitEtNouveauxMouvements() {
        assertThat(emplacements.transit().getNom()).isEqualTo("En transit");
        long sat = f.satellite("Chirurgie", "Bloc 1");
        long central = f.central();
        long transit = emplacements.transit().getId();
        long p = f.produit("P00001", "Compresse", 10, 0, "1.00");
        long lot = f.lot(p, "AB1", LocalDate.of(2027, 6, 30), "1.0000");
        long u = f.utilisateur();

        stock.enregistrer(new MouvementCommand(MouvementType.RECEPTION, lot, 10, null, central, null, null), u);
        stock.enregistrer(new MouvementCommand(MouvementType.ENVOI, lot, 10, central, transit, "DEMANDE", 1L), u);
        stock.enregistrer(new MouvementCommand(MouvementType.RECEPTION_ENVOI, lot, 4, transit, sat, "DEMANDE", 1L), u);
        stock.enregistrer(new MouvementCommand(MouvementType.RETOUR_TRANSIT, lot, 3, transit, central, "DEMANDE", 1L), u);
        stock.enregistrer(new MouvementCommand(MouvementType.PERTE_TRANSIT, lot, 3, transit, null, "DEMANDE", 1L), u);

        assertThat(f.stock(lot, central)).isEqualTo(3);
        assertThat(f.stock(lot, transit)).isZero();
        assertThat(f.stock(lot, sat)).isEqualTo(4);
    }
}
