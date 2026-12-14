package com.clinique.pharmacie.tableau;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsInAnyOrder;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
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
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/** Alertes, seuils par pharmacie, tableau de bord et vue de toutes les pharmacies (cahier des charges §11). */
@IntegrationTest
class TableauIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;
    @Autowired Fixtures f;
    @Autowired StockService stock;
    @Autowired JdbcClient jdbc;

    long central;
    long bloc;
    long reanimation;
    long serum;
    long gants;
    long compresse;
    long lotSerum;
    long lotGants;
    long lotPerime;
    long lotProche;
    long u;

    @BeforeEach
    void donnees() {
        central = f.central();
        bloc = f.satellite("Chirurgie", "Bloc 1");
        reanimation = f.satellite("Réanimation", "Box");
        // Horloge des tests : 8 décembre 2026.
        serum = f.produit("P00001", "Sérum salé 500 ml", 20, 50, "2.00");
        gants = f.produit("P00002", "Gants stériles", 50, 0, "0.50");
        compresse = f.produit("P00003", "Compresse", 10, 10, "1.00");
        lotSerum = f.lot(serum, "S-1", LocalDate.of(2028, 1, 31), "2.0000");
        lotGants = f.lot(gants, "G-1", LocalDate.of(2028, 6, 30), "0.5000");
        lotPerime = f.lot(gants, "G-0", LocalDate.of(2026, 11, 30), "0.5000");
        lotProche = f.lot(serum, "S-0", LocalDate.of(2027, 2, 15), "2.0000");
        f.stockCentral(lotSerum, 30);
        f.stockCentral(lotGants, 400);
        f.stockCentral(lotPerime, 10);
        u = f.utilisateur();
        stock.enregistrer(new MouvementCommand(MouvementType.RECEPTION, lotProche, 8, null, bloc, null, null), u);
        stock.enregistrer(new MouvementCommand(MouvementType.RECEPTION, lotGants, 100, null, bloc, null, null), u);
    }

    private ResultActions lire(RequestPostProcessor qui, String url) throws Exception {
        return mvc.perform(get(url).with(qui));
    }

    private ResultActions ecrire(RequestPostProcessor qui, String url, String corps) throws Exception {
        return mvc.perform(put(url).with(qui).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(corps));
    }

    private void sortie(long lot, int quantite, long depuis) {
        stock.enregistrer(new MouvementCommand(MouvementType.SORTIE, lot, quantite, depuis, null, "SORTIE", 1L), u);
    }

    @Test
    void alertesDeStockPeremptionDemandesEtTransferts() throws Exception {
        // Sérum : seuil central 50, disponible 30 → stock faible. Compresse : seuil 10, rien → rupture.
        ecrire(users.pharmacien(), "/api/seuils/" + bloc + "/" + gants, "{\"seuilMin\":150,\"seuilMax\":300}")
                .andExpect(status().isOk());
        f.demandeEnvoyee(reanimation, serum, 5);
        long expediee = f.demandeExpediee(reanimation, gants, lotGants, 20);
        jdbc.sql("update demande set expediee_le = expediee_le - interval '5 days' where id = ?").param(expediee)
                .update();
        long bloque = f.lot(compresse, "C-B", LocalDate.of(2028, 3, 31), "1.0000");
        f.stockCentral(bloque, 4);
        jdbc.sql("update lot set bloque = true, motif_blocage = 'Rappel' where id = ?").param(bloque).update();

        lire(users.pharmacien(), "/api/alertes")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.compteurs.RUPTURE").value(1))
                .andExpect(jsonPath("$.compteurs.STOCK_FAIBLE").value(2))
                .andExpect(jsonPath("$.compteurs.PERIME").value(1))
                .andExpect(jsonPath("$.compteurs.PEREMPTION_PROCHE").value(1))
                .andExpect(jsonPath("$.compteurs.NOUVELLE_DEMANDE").value(1))
                .andExpect(jsonPath("$.compteurs.TRANSFERT_NON_RECEPTIONNE").value(1))
                .andExpect(jsonPath("$.compteurs.STOCK_BLOQUE").value(1))
                .andExpect(jsonPath("$.compteurs.ECART_INVENTAIRE").value(0))
                .andExpect(jsonPath("$.critiques").value(2))
                .andExpect(jsonPath("$.alertes[0].gravite").value("CRITIQUE"));

        // Gants au bloc : 100 pour un seuil de 150 → quantité suggérée jusqu'au maximum 300.
        lire(users.pharmacien(), "/api/alertes?type=STOCK_FAIBLE&emplacementId=" + bloc)
                .andExpect(jsonPath("$.alertes", hasSize(1)))
                .andExpect(jsonPath("$.alertes[0].produitNom").value("Gants stériles"))
                .andExpect(jsonPath("$.alertes[0].quantite").value(100))
                .andExpect(jsonPath("$.alertes[0].seuil").value(150))
                .andExpect(jsonPath("$.alertes[0].quantiteSuggeree").value(200));
        lire(users.pharmacien(), "/api/alertes?type=TRANSFERT_NON_RECEPTIONNE")
                .andExpect(jsonPath("$.alertes[0].jours").value(5))
                .andExpect(jsonPath("$.alertes[0].documentId").value((int) expediee));

        // Le bloc ne voit que ses alertes, jamais les nouvelles demandes, et pas celles d'une autre pharmacie.
        lire(users.satellite(bloc), "/api/alertes")
                .andExpect(jsonPath("$.alertes[*].emplacementId", everyItem(is((int) bloc))))
                .andExpect(jsonPath("$.compteurs.NOUVELLE_DEMANDE").value(0))
                .andExpect(jsonPath("$.compteurs.STOCK_FAIBLE").value(1))
                .andExpect(jsonPath("$.compteurs.PEREMPTION_PROCHE").value(1));
        lire(users.satellite(bloc), "/api/alertes?emplacementId=" + reanimation).andExpect(status().isForbidden());
        lire(users.pharmacien(), "/api/demandes/compteurs").andExpect(jsonPath("$.alertes").value(2));
    }

    @Test
    void seuilsParPharmacie() throws Exception {
        String url = "/api/seuils/" + bloc + "/" + serum;
        ecrire(users.pharmacien(), url, "{\"seuilMin\":20,\"seuilMax\":10}")
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("SEUIL_MAX_INVALIDE"));
        ecrire(users.satellite(bloc), url, "{\"seuilMin\":20}").andExpect(status().isForbidden());
        ecrire(users.preparateur(), url, "{\"seuilMin\":20}").andExpect(status().isForbidden());
        ecrire(users.pharmacien(), url, "{\"seuilMin\":20,\"seuilMax\":40}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.seuilMin").value(20))
                .andExpect(jsonPath("$.disponible").value(8))
                .andExpect(jsonPath("$.etat").value("FAIBLE"))
                .andExpect(jsonPath("$.personnalise").value(true))
                .andExpect(jsonPath("$.quantiteSuggeree").value(32));

        // Le bloc lit ses propres seuils ; la centrale garde le seuil du produit.
        lire(users.satellite(bloc), "/api/seuils?etat=FAIBLE")
                .andExpect(jsonPath("$.content[*].produitNom", contains("Sérum salé 500 ml")));
        lire(users.satellite(bloc), "/api/seuils?emplacementId=" + reanimation).andExpect(status().isForbidden());
        lire(users.consultation(), "/api/seuils?emplacementId=" + central + "&q=sérum")
                .andExpect(jsonPath("$.content[0].seuilMin").value(50))
                .andExpect(jsonPath("$.content[0].personnalise").value(false));
        lire(users.pharmacien(), "/api/seuils?emplacementId=" + reanimation + "&etat=SANS_SEUIL")
                .andExpect(jsonPath("$.total").value(3));

        mvc.perform(delete(url).with(users.pharmacien()).with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.seuilMin").value(0))
                .andExpect(jsonPath("$.etat").value("SANS_SEUIL"));
        org.assertj.core.api.Assertions.assertThat(jdbc.sql(
                "select count(*) from journal_audit where action = 'MODIFICATION_SEUIL'").query(Long.class).single())
                .isEqualTo(2);
    }

    @Test
    void tableauDeBordDeLaCentraleEtDuneSatellite() throws Exception {
        sortie(lotGants, 30, bloc);
        sortie(lotProche, 2, bloc);

        lire(users.pharmacien(), "/api/tableau-de-bord")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.du").value("2026-11-09"))
                .andExpect(jsonPath("$.au").value("2026-12-08"))
                .andExpect(jsonPath("$.granularite").value("JOUR"))
                .andExpect(jsonPath("$.evolution", hasSize(30)))
                .andExpect(jsonPath("$.evolution[29].sorties").value(19.0))
                // 30 × 2 + 400 × 0,5 au centre ; 70 × 0,5 + 6 × 2 au bloc.
                .andExpect(jsonPath("$.indicateurs.valeurCentrale").value(260.0))
                .andExpect(jsonPath("$.indicateurs.valeurSatellites").value(47.0))
                .andExpect(jsonPath("$.indicateurs.valeurPerimee").value(5.0))
                .andExpect(jsonPath("$.indicateurs.valeurSortie").value(19.0))
                .andExpect(jsonPath("$.indicateurs.quantiteSortie").value(32))
                .andExpect(jsonPath("$.indicateurs.lotsPerimes").value(1))
                .andExpect(jsonPath("$.indicateurs.lotsPeremptionProche").value(1))
                .andExpect(jsonPath("$.indicateurs.ruptures").value(1))
                .andExpect(jsonPath("$.valeurParPharmacie[*].nom", hasSize(3)))
                .andExpect(jsonPath("$.consommationParPharmacie[0].emplacementId").value((int) bloc))
                .andExpect(jsonPath("$.consommationParPharmacie[0].valeur").value(19.0))
                .andExpect(jsonPath("$.topProduits[0].nom").value("Gants stériles"))
                .andExpect(jsonPath("$.ruptures[0].produitNom").value("Compresse"))
                .andExpect(jsonPath("$.peremptions[0].lotNumero").value("S-0"))
                .andExpect(jsonPath("$.alertes.RUPTURE").value(1));

        lire(users.pharmacien(), "/api/tableau-de-bord?du=2026-01-01&au=2026-12-08")
                .andExpect(jsonPath("$.granularite").value("MOIS"))
                .andExpect(jsonPath("$.evolution", hasSize(12)));
        lire(users.pharmacien(), "/api/tableau-de-bord?du=2026-12-09&au=2026-12-08")
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("PERIODE_INVALIDE"));

        // Une pharmacie satellite ne voit que la sienne, même sans filtre.
        lire(users.satellite(bloc), "/api/tableau-de-bord")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.emplacementId").value((int) bloc))
                .andExpect(jsonPath("$.indicateurs.valeurCentrale").value(0.0))
                .andExpect(jsonPath("$.indicateurs.valeurSatellites").value(47.0))
                .andExpect(jsonPath("$.valeurParPharmacie", hasSize(1)));
        lire(users.satellite(bloc), "/api/tableau-de-bord?emplacementId=" + central).andExpect(status().isForbidden());
        lire(users.consultation(), "/api/tableau-de-bord?emplacementId=" + central)
                .andExpect(jsonPath("$.indicateurs.valeurSortie").value(0.0));
    }

    @Test
    void quantitesNonServies() throws Exception {
        long id = f.demandeEnvoyee(bloc, serum, 40);
        var pharmacien = users.details("pharmacien", com.clinique.pharmacie.utilisateur.Role.PHARMACIEN);
        jdbc.sql("update ligne_demande set quantite_accordee = 25, motif = 'STOCK_INSUFFISANT' where demande_id = ?")
                .param(id).update();
        jdbc.sql("update demande set statut = 'VALIDEE', validee_le = envoyee_le, validee_par = ? where id = ?")
                .params(pharmacien.id(), id).update();

        lire(users.pharmacien(), "/api/tableau-de-bord")
                .andExpect(jsonPath("$.indicateurs.quantiteDemandee").value(40))
                .andExpect(jsonPath("$.indicateurs.quantiteAccordee").value(25))
                .andExpect(jsonPath("$.indicateurs.tauxService").value(0.625))
                .andExpect(jsonPath("$.indicateurs.demandesAPreparer").value(1))
                .andExpect(jsonPath("$.nonServis[0].quantiteNonServie").value(15))
                .andExpect(jsonPath("$.nonServis[0].motifPrincipal").value("STOCK_INSUFFISANT"))
                .andExpect(jsonPath("$.demandes[0].statut").value("VALIDEE"));
    }

    @Test
    void dispositionDesBlocsParUtilisateur() throws Exception {
        lire(users.pharmacien(), "/api/tableau-de-bord/disposition")
                .andExpect(jsonPath("$.parDefaut").value(true))
                .andExpect(jsonPath("$.blocs", hasSize(10)));
        ecrire(users.pharmacien(), "/api/tableau-de-bord/disposition", "{\"blocs\":[\"RUPTURES\",\"INDICATEURS\"]}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.blocs", contains("RUPTURES", "INDICATEURS")))
                .andExpect(jsonPath("$.parDefaut").value(false));
        lire(users.pharmacien(), "/api/tableau-de-bord/disposition")
                .andExpect(jsonPath("$.blocs", contains("RUPTURES", "INDICATEURS")));
        // Un autre compte garde sa propre disposition.
        lire(users.admin(), "/api/tableau-de-bord/disposition").andExpect(jsonPath("$.parDefaut").value(true));

        ecrire(users.pharmacien(), "/api/tableau-de-bord/disposition", "{\"blocs\":[\"RUPTURES\",\"RUPTURES\"]}")
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("BLOC_INVALIDE"));
        ecrire(users.satellite(bloc), "/api/tableau-de-bord/disposition", "{\"blocs\":[\"VALEUR_PHARMACIES\"]}")
                .andExpect(status().isBadRequest());
        ecrire(users.satellite(bloc), "/api/tableau-de-bord/disposition", "{\"blocs\":[]}")
                .andExpect(status().isOk()).andExpect(jsonPath("$.blocs", hasSize(0)));

        mvc.perform(delete("/api/tableau-de-bord/disposition").with(users.pharmacien()).with(csrf()))
                .andExpect(jsonPath("$.parDefaut").value(true));
    }

    @Test
    void matriceDuStockDeToutesLesPharmacies() throws Exception {
        f.demandeValidee(reanimation, serum, 6);
        stock.enregistrer(new MouvementCommand(MouvementType.ISOLEMENT, lotSerum, 5, central,
                jdbc.sql("select id from emplacement where type = 'QUARANTAINE'").query(Long.class).single(), null,
                null), u);

        lire(users.consultation(), "/api/stock/matrice")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.emplacements[0].type").value("CENTRAL"))
                .andExpect(jsonPath("$.emplacements", hasSize(3)))
                .andExpect(jsonPath("$.total").value(3))
                .andExpect(jsonPath("$.lignes[*].nom", contains("Compresse", "Gants stériles", "Sérum salé 500 ml")))
                // Gants : 400 au centre + 10 périmés ; 100 au bloc.
                .andExpect(jsonPath("$.lignes[1].cellules[0].disponible").value(400))
                .andExpect(jsonPath("$.lignes[1].cellules[0].perime").value(10))
                .andExpect(jsonPath("$.lignes[1].disponibleTotal").value(500))
                // Sérum : 25 au centre (5 en quarantaine), 6 réservés pour la réanimation.
                .andExpect(jsonPath("$.lignes[2].cellules[0].disponible").value(25))
                .andExpect(jsonPath("$.lignes[2].cellules[0].etat").value("FAIBLE"))
                .andExpect(jsonPath("$.lignes[2].reserve").value(6))
                .andExpect(jsonPath("$.lignes[2].quarantaine").value(5));
        lire(users.pharmacien(), "/api/stock/matrice?alerte=true")
                .andExpect(jsonPath("$.lignes[*].nom", containsInAnyOrder("Compresse", "Sérum salé 500 ml")));
        lire(users.satellite(bloc), "/api/stock/matrice").andExpect(status().isForbidden());
    }

    @Test
    void ecartDInventaireValideRecemment() throws Exception {
        long admin = f.utilisateur();
        long inv = jdbc.sql("""
                        insert into inventaire (numero, emplacement_id, statut, cree_par, cree_le, valide_par, valide_le)
                        values ('INV-2026-00001', ?, 'VALIDE', ?, now(), ?, timestamptz '2026-12-07 09:00+01')
                        returning id""").params(bloc, admin, admin).query(Long.class).single();
        jdbc.sql("""
                        insert into ligne_inventaire (inventaire_id, lot_id, quantite_theorique, quantite_comptee, motif_ecart)
                        values (?, ?, 100, 96, 'Casse'), (?, ?, 8, 8, null)""")
                .params(inv, lotGants, inv, lotProche).update();
        lire(users.satellite(bloc), "/api/alertes?type=ECART_INVENTAIRE")
                .andExpect(jsonPath("$.alertes", hasSize(1)))
                .andExpect(jsonPath("$.alertes[0].reference").value("INV-2026-00001"))
                .andExpect(jsonPath("$.alertes[0].quantite").value(1))
                .andExpect(jsonPath("$.alertes[0].documentType").value("INVENTAIRE"));
        lire(users.satellite(reanimation), "/api/alertes").andExpect(jsonPath("$.compteurs.ECART_INVENTAIRE").value(0));
    }

    @Test
    void demandeAideeParLesSeuils() throws Exception {
        ecrire(users.pharmacien(), "/api/seuils/" + bloc + "/" + serum, "{\"seuilMin\":10,\"seuilMax\":40}")
                .andExpect(status().isOk());
        // Le bloc a 8 sérums (seuil 10, maximum 40) : 32 suggérés ; 100 gants sans seuil : rien.
        lire(users.satellite(bloc), "/api/demandes/suggestions")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].nom").value("Sérum salé 500 ml"))
                .andExpect(jsonPath("$[0].quantitePharmacie").value(8))
                .andExpect(jsonPath("$[0].quantiteCentrale").value(30))
                .andExpect(jsonPath("$[0].quantiteSuggeree").value(32));
        lire(users.satellite(bloc), "/api/demandes/produits?q=gants")
                .andExpect(jsonPath("$[0].quantitePharmacie").value(100))
                .andExpect(jsonPath("$[0].seuilMin").doesNotExist())
                .andExpect(jsonPath("$[0].quantiteSuggeree").doesNotExist());
        lire(users.pharmacien(), "/api/demandes/produits?q=sérum")
                .andExpect(jsonPath("$[0].quantitePharmacie").doesNotExist());
        lire(users.pharmacien(), "/api/demandes/suggestions").andExpect(status().isForbidden());
    }

    @Test
    void parametresDAlerte() throws Exception {
        lire(users.pharmacien(), "/api/parametres/alertes").andExpect(jsonPath("$.peremptionJours").value(90));
        String corps = "{\"peremptionJours\":30,\"transfertJours\":3,\"ecartInventaireJours\":15,\"couvertureJours\":7}";
        ecrire(users.pharmacien(), "/api/parametres/alertes", corps).andExpect(status().isForbidden());
        ecrire(users.admin(), "/api/parametres/alertes", corps)
                .andExpect(status().isOk()).andExpect(jsonPath("$.peremptionJours").value(30));
        ecrire(users.admin(), "/api/parametres/alertes", corps.replace("30", "0")).andExpect(status().isBadRequest());
        // Le lot qui périme le 15 février 2027 (69 jours) n'est plus « proche » avec un délai de 30 jours.
        lire(users.pharmacien(), "/api/alertes").andExpect(jsonPath("$.compteurs.PEREMPTION_PROCHE").value(0));
    }
}
