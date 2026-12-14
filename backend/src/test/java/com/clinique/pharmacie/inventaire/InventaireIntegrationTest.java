package com.clinique.pharmacie.inventaire;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;

import com.clinique.pharmacie.stock.MouvementCommand;
import com.clinique.pharmacie.stock.MouvementType;
import com.clinique.pharmacie.stock.StockService;
import com.clinique.pharmacie.support.Fixtures;
import com.clinique.pharmacie.support.IntegrationTest;
import com.clinique.pharmacie.support.TestUsers;
import com.jayway.jsonpath.JsonPath;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/** Inventaires : comptage, soumission, validation avec régularisation du stock (cahier des charges §10). */
@IntegrationTest
class InventaireIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;
    @Autowired Fixtures f;
    @Autowired StockService stock;
    @Autowired JdbcClient jdbc;

    long central;
    long sat;
    long autreSat;
    long lotA;
    long lotB;
    long lotC;

    @BeforeEach
    void donnees() {
        central = f.central();
        sat = f.satellite("Chirurgie", "Bloc 1");
        autreSat = f.satellite("Gynécologie", "Salle 2");
        long compresse = f.produit("P00001", "Compresse stérile", 10, 0, "1.50");
        long seringue = f.produit("P00002", "Seringue 5 ml", 100, 0, "0.20");
        lotA = f.lot(compresse, "L-A", LocalDate.of(2027, 6, 30), "1.5000");
        lotB = f.lot(seringue, "L-B", LocalDate.of(2028, 1, 31), "0.2000");
        lotC = f.lot(seringue, "L-C", LocalDate.of(2029, 1, 31), "0.2000");
        f.stockCentral(lotA, 100);
        f.stockCentral(lotB, 20);
        long u = f.utilisateur();
        stock.enregistrer(new MouvementCommand(MouvementType.RECEPTION, lotA, 12, null, sat, null, null), u);
    }

    private ResultActions creer(RequestPostProcessor qui, String corps) throws Exception {
        return mvc.perform(post("/api/inventaires").with(qui).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content(corps));
    }

    private long ouvrir(RequestPostProcessor qui, String corps) throws Exception {
        String json = creer(qui, corps).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return ((Number) JsonPath.read(json, "$.id")).longValue();
    }

    private long ligne(long inventaire, long lot) {
        return jdbc.sql("select id from ligne_inventaire where inventaire_id = ? and lot_id = ?")
                .params(inventaire, lot).query(Long.class).single();
    }

    private ResultActions compter(RequestPostProcessor qui, long inventaire, long lot, Integer quantite, String motif)
            throws Exception {
        String corps = "{\"quantiteComptee\":" + quantite + ",\"motifEcart\":" + (motif == null ? "null" : "\"" + motif + "\"")
                + "}";
        return mvc.perform(put("/api/inventaires/" + inventaire + "/lignes/" + ligne(inventaire, lot)).with(qui)
                .with(csrf()).contentType(MediaType.APPLICATION_JSON).content(corps));
    }

    private ResultActions scanner(RequestPostProcessor qui, long inventaire, long lot, int quantite) throws Exception {
        return mvc.perform(post("/api/inventaires/" + inventaire + "/comptages").with(qui).with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"lotId\":" + lot + ",\"quantite\":" + quantite + "}"));
    }

    private ResultActions action(RequestPostProcessor qui, long inventaire, String action, String corps)
            throws Exception {
        var req = post("/api/inventaires/" + inventaire + "/" + action).with(qui).with(csrf());
        if (corps != null) {
            req = req.contentType(MediaType.APPLICATION_JSON).content(corps);
        }
        return mvc.perform(req);
    }

    @Test
    void comptage_soumission_et_validation_regularisent_le_stock_central() throws Exception {
        long inv = ouvrir(users.preparateur(), "{\"note\":\"Inventaire annuel\"}");
        mvc.perform(get("/api/inventaires/" + inv).with(users.preparateur()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.numero").value(Matchers.matchesPattern("INV-2026-\\d{5}")))
                .andExpect(jsonPath("$.statut").value("EN_COURS"))
                .andExpect(jsonPath("$.emplacementType").value("CENTRAL"))
                .andExpect(jsonPath("$.lignes.length()").value(2))
                .andExpect(jsonPath("$.lignes[?(@.lotNumero == 'L-A')].quantiteTheorique").value(100))
                .andExpect(jsonPath("$.lignes[?(@.lotNumero == 'L-A')].quantiteComptee").value(Matchers.contains((Object) null)));

        creer(users.pharmacien(), "{}").andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INVENTAIRE_DEJA_OUVERT"));
        action(users.preparateur(), inv, "soumission", null).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("COMPTAGE_INCOMPLET"));

        compter(users.preparateur(), inv, lotA, 96, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.ecart").value(-4))
                .andExpect(jsonPath("$.valeurEcart").value(-6.0))
                .andExpect(jsonPath("$.comptePar").isNotEmpty());
        scanner(users.preparateur(), inv, lotB, 15).andExpect(status().isOk());
        scanner(users.preparateur(), inv, lotB, 5).andExpect(status().isOk())
                .andExpect(jsonPath("$.quantiteComptee").value(20))
                .andExpect(jsonPath("$.ecart").value(0));

        action(users.preparateur(), inv, "soumission", null).andExpect(status().isOk())
                .andExpect(jsonPath("$.statut").value("SOUMIS"))
                .andExpect(jsonPath("$.resume.ecarts").value(1))
                .andExpect(jsonPath("$.resume.manquants").value(1))
                .andExpect(jsonPath("$.resume.valeurManquants").value(6.0));
        compter(users.preparateur(), inv, lotA, 97, null).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INVENTAIRE_FERME"));
        action(users.preparateur(), inv, "validation", null).andExpect(status().isForbidden());
        mvc.perform(get("/api/demandes/compteurs").with(users.pharmacien()))
                .andExpect(jsonPath("$.inventaires").value(1));

        action(users.pharmacien(), inv, "validation", null).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MOTIF_ECART_REQUIS"));
        compter(users.pharmacien(), inv, lotA, 96, "Casse non déclarée").andExpect(status().isOk());
        action(users.pharmacien(), inv, "validation", null).andExpect(status().isOk())
                .andExpect(jsonPath("$.statut").value("VALIDE"))
                .andExpect(jsonPath("$.valideLe").isNotEmpty())
                .andExpect(jsonPath("$.lignes[?(@.lotNumero == 'L-A')].quantiteAvant").value(100))
                .andExpect(jsonPath("$.lignes[?(@.lotNumero == 'L-A')].quantiteApres").value(96));

        assertThat(f.stock(lotA, central)).isEqualTo(96);
        assertThat(f.stock(lotB, central)).isEqualTo(20);
        assertThat(jdbc.sql("""
                        select count(*) from mouvement where type = 'AJUSTEMENT_INVENTAIRE' and lot_id = ? and quantite = 4
                          and source_id = ? and destination_id is null and document_type = 'INVENTAIRE' and document_id = ?""")
                .params(lotA, central, inv).query(Long.class).single()).isEqualTo(1);
        assertThat(jdbc.sql("select count(*) from mouvement where type = 'AJUSTEMENT_INVENTAIRE' and lot_id = ?")
                .param(lotB).query(Long.class).single()).isZero();
        assertThat(jdbc.sql("select details from journal_audit where action = 'VALIDATION_INVENTAIRE' and entite_id = ?")
                .param(inv).query(String.class).single()).contains("Compresse stérile (lot L-A) -4 (100 → 96, Casse non déclarée)");
        creer(users.pharmacien(), "{}").andExpect(status().isCreated());
    }

    @Test
    void comptage_a_l_aveugle_cache_les_quantites_attendues_a_ceux_qui_comptent() throws Exception {
        long inv = ouvrir(users.preparateur(), "{\"aveugle\":true}");
        compter(users.preparateur(), inv, lotA, 90, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.quantiteTheorique").value(Matchers.nullValue()))
                .andExpect(jsonPath("$.ecart").value(Matchers.nullValue()))
                .andExpect(jsonPath("$.stockActuel").value(Matchers.nullValue()));
        mvc.perform(get("/api/inventaires/" + inv).with(users.preparateur()))
                .andExpect(jsonPath("$.quantitesMasquees").value(true))
                .andExpect(jsonPath("$.resume.ecarts").value(Matchers.nullValue()));
        mvc.perform(get("/api/inventaires").with(users.preparateur()))
                .andExpect(jsonPath("$.content[0].ecarts").value(Matchers.nullValue()));
        mvc.perform(get("/api/inventaires/" + inv).with(users.pharmacien()))
                .andExpect(jsonPath("$.quantitesMasquees").value(false))
                .andExpect(jsonPath("$.lignes[?(@.lotNumero == 'L-A')].ecart").value(-10));
    }

    @Test
    void la_pharmacie_compte_son_stock_la_centrale_renvoie_puis_la_pharmacie_annule() throws Exception {
        long inv = ouvrir(users.satellite(sat), "{}");
        mvc.perform(get("/api/inventaires/" + inv).with(users.satellite(sat)))
                .andExpect(jsonPath("$.emplacementType").value("SATELLITE"))
                .andExpect(jsonPath("$.lignes.length()").value(1));
        mvc.perform(get("/api/inventaires/" + inv).with(users.satellite(autreSat))).andExpect(status().isNotFound());
        mvc.perform(get("/api/inventaires").with(users.satellite(autreSat))).andExpect(jsonPath("$.total").value(0));
        mvc.perform(get("/api/inventaires/" + inv).with(users.pharmacien())).andExpect(status().isOk());
        compter(users.pharmacien(), inv, lotA, 12, null).andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ACCES_REFUSE"));

        // Un lot trouvé en rayon mais absent du stock enregistré : attendu 0, excédent.
        scanner(users.satellite(sat), inv, lotC, 3).andExpect(status().isOk())
                .andExpect(jsonPath("$.quantiteTheorique").value(0))
                .andExpect(jsonPath("$.ecart").value(3));
        mvc.perform(get("/api/inventaires/" + inv + "/lots").param("q", "serin").with(users.satellite(sat)))
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[?(@.lotNumero == 'L-C')].dansInventaire").value(true));
        action(users.satellite(sat), inv, "non-comptes-a-zero", null).andExpect(status().isOk())
                .andExpect(jsonPath("$.resume.comptees").value(2));
        action(users.satellite(sat), inv, "soumission", null).andExpect(status().isOk());

        action(users.pharmacien(), inv, "renvoi", "{\"motif\":\"Recomptez les compresses\"}").andExpect(status().isOk())
                .andExpect(jsonPath("$.statut").value("EN_COURS"))
                .andExpect(jsonPath("$.motifRenvoi").value("Recomptez les compresses"));
        mvc.perform(get("/api/demandes/compteurs").with(users.satellite(sat)))
                .andExpect(jsonPath("$.inventaires").value(1));
        action(users.pharmacien(), inv, "renvoi", "{\"motif\":\"Encore\"}").andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INVENTAIRE_NON_SOUMIS"));

        action(users.satellite(sat), inv, "annulation", "{\"motif\":\"Pharmacie fermée ce jour\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.statut").value("ANNULE"))
                .andExpect(jsonPath("$.motifAnnulation").value("Pharmacie fermée ce jour"));
        assertThat(f.stock(lotA, sat)).isEqualTo(12);
        assertThat(f.stock(lotC, sat)).isZero();
        scanner(users.satellite(sat), inv, lotA, 1).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INVENTAIRE_FERME"));
    }

    @Test
    void un_stock_qui_a_baisse_pendant_le_comptage_bloque_la_validation() throws Exception {
        long inv = ouvrir(users.pharmacien(), "{}");
        compter(users.pharmacien(), inv, lotA, 95, "Écart constaté").andExpect(status().isOk());
        compter(users.pharmacien(), inv, lotB, 20, null).andExpect(status().isOk());
        stock.enregistrer(new MouvementCommand(MouvementType.DESTRUCTION, lotA, 98, central, null, null, null),
                f.utilisateur());
        action(users.pharmacien(), inv, "validation", null).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("STOCK_INSUFFISANT"));
        assertThat(f.stock(lotA, central)).isEqualTo(2);
    }

    @Test
    void inventaire_partiel_et_droits() throws Exception {
        creer(users.consultation(), "{}").andExpect(status().isForbidden());
        long autreCategorie = jdbc.sql("select id from categorie where nom <> 'Consommable' order by id limit 1")
                .query(Long.class).single();
        long inv = ouvrir(users.preparateur(), "{\"categorieId\":" + autreCategorie + "}");
        mvc.perform(get("/api/inventaires/" + inv).with(users.consultation()))
                .andExpect(jsonPath("$.lignes.length()").value(0))
                .andExpect(jsonPath("$.categorie").isNotEmpty());
        scanner(users.preparateur(), inv, lotA, 1).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("LOT_HORS_INVENTAIRE"));
        action(users.consultation(), inv, "annulation", "{\"motif\":\"x\"}").andExpect(status().isForbidden());
        creer(users.pharmacien(), "{\"categorieId\":999999}").andExpect(status().isConflict());
        action(users.pharmacien(), inv, "annulation", "{\"motif\":\" \"}").andExpect(status().isBadRequest());
        action(users.pharmacien(), inv, "annulation", "{\"motif\":\"Erreur de catégorie\"}").andExpect(status().isOk());
        creer(users.pharmacien(), "{\"categorieId\":999999}").andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("CATEGORIE_INTROUVABLE"));
    }
}
