package com.clinique.pharmacie.achat;

import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.clinique.pharmacie.achat.BonDemandeDtos.BonRequest;
import com.clinique.pharmacie.achat.BonDemandeDtos.LigneBonRequest;
import com.clinique.pharmacie.fournisseur.TarifService;
import com.clinique.pharmacie.reception.CodeSource;
import com.clinique.pharmacie.reception.ModeQuantite;
import com.clinique.pharmacie.reception.ReceptionDtos.CreerReceptionRequest;
import com.clinique.pharmacie.reception.ReceptionDtos.LigneRequest;
import com.clinique.pharmacie.reception.ReceptionService;
import com.clinique.pharmacie.support.Fixtures;
import com.clinique.pharmacie.support.IntegrationTest;
import com.clinique.pharmacie.support.TestUsers;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

@IntegrationTest
class SuggestionIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired TestUsers users;
    @Autowired Fixtures f;
    @Autowired BonDemandeService bons;
    @Autowired ReceptionService receptions;
    @Autowired TarifService tarifs;

    long p1;
    long p2;
    int numero;

    @BeforeEach
    void donnees() {
        p1 = f.produit("P-SG1", "Compresse stérile", 10, 0, "1.00");
        p2 = f.produit("P-SG2", "Bande Velpeau", 5, 0, "1.00");
    }

    private long bon(LigneBonRequest... lignes) {
        return bons.creer(new BonRequest("BC-SG-" + (++numero), LocalDate.of(2026, 12, 8), null, null,
                List.of(lignes)), f.utilisateur()).id();
    }

    private static LigneBonRequest boites(long produit, int quantite) {
        return new LigneBonRequest(produit, ModeQuantite.BOITE, quantite);
    }

    /** Réception sans bon d'une boîte au prix donné. */
    private void recu(long fournisseur, long produit, String prixBoite) {
        receptions.creer(new CreerReceptionRequest(fournisseur, null, LocalDate.of(2026, 12, 1),
                List.of(new LigneRequest(produit, "L-" + fournisseur + "-" + produit, LocalDate.of(2028, 1, 31),
                        ModeQuantite.BOITE, 1, new BigDecimal(prixBoite), CodeSource.GS1_AVEC_LOT)), null),
                f.utilisateur());
    }

    private void tarif(long fournisseur, long produit, String prixBoite) {
        tarifs.enregistrer(fournisseur, produit, new BigDecimal(prixBoite));
    }

    private ResultActions suggestion(long bonId) throws Exception {
        return mvc.perform(get("/api/bons-demande/" + bonId + "/suggestion").with(users.consultation()))
                .andExpect(status().isOk());
    }

    private static String chez(String nom) {
        return "$.fournisseurs[?(@.nom == '" + nom + "')]";
    }

    @Test
    void prixDeDerniereReceptionEnBoite() throws Exception {
        long a = f.fournisseur("A");
        recu(a, p1, "120.00");
        suggestion(bon(boites(p1, 5)))
                .andExpect(jsonPath("$.nombreLignes").value(1))
                .andExpect(jsonPath(chez("A") + ".lignes[0].prixUnitaire").value(120.0))
                .andExpect(jsonPath(chez("A") + ".lignes[0].montant").value(600.0))
                .andExpect(jsonPath(chez("A") + ".lignes[0].source").value("RECEPTION"))
                .andExpect(jsonPath(chez("A") + ".totalEstime").value(600.0))
                .andExpect(jsonPath(chez("A") + ".derniereLivraison").value("2026-12-01"));
    }

    @Test
    void unitesGratuitesNeSontPasUnPrix() throws Exception {
        long a = f.fournisseur("A");
        recu(a, p1, "120.00");
        receptions.creer(new CreerReceptionRequest(a, null, LocalDate.of(2026, 12, 5),
                List.of(new LigneRequest(p1, "UG-1", LocalDate.of(2028, 1, 31), ModeQuantite.BOITE, 1,
                        BigDecimal.ZERO, CodeSource.GS1_AVEC_LOT)), null), f.utilisateur());
        suggestion(bon(boites(p1, 2)))
                .andExpect(jsonPath(chez("A") + ".lignes[0].prixUnitaire").value(120.0))
                .andExpect(jsonPath(chez("A") + ".totalEstime").value(240.0));
    }

    @Test
    void tarifSiAucuneReception() throws Exception {
        long b = f.fournisseur("B");
        tarif(b, p1, "110.00");
        suggestion(bon(new LigneBonRequest(p1, ModeQuantite.UNITE, 5)))
                .andExpect(jsonPath(chez("B") + ".lignes[0].prixUnitaire").value(11.0))
                .andExpect(jsonPath(chez("B") + ".lignes[0].montant").value(55.0))
                .andExpect(jsonPath(chez("B") + ".lignes[0].source").value("TARIF"));
    }

    @Test
    void receptionPrioritaireSurTarif() throws Exception {
        long a = f.fournisseur("A");
        recu(a, p1, "120.00");
        tarif(a, p1, "100.00");
        suggestion(bon(boites(p1, 1)))
                .andExpect(jsonPath(chez("A") + ".lignes[0].prixUnitaire").value(120.0))
                .andExpect(jsonPath(chez("A") + ".lignes[0].source").value("RECEPTION"));
    }

    @Test
    void moinsCherParmiCouvertureMax() throws Exception {
        long a = f.fournisseur("A");
        long b = f.fournisseur("B");
        recu(a, p1, "120.00");
        recu(a, p2, "200.00");
        tarif(b, p1, "60.00");
        suggestion(bon(boites(p1, 5), boites(p2, 2)))
                .andExpect(jsonPath("$.nombreLignes").value(2))
                .andExpect(jsonPath("$.fournisseurs[0].nom").value("A"))
                .andExpect(jsonPath("$.fournisseurs[0].totalEstime").value(1000.0))
                .andExpect(jsonPath("$.fournisseurs[0].moinsCher").value(true))
                .andExpect(jsonPath("$.fournisseurs[0].partiel").value(false))
                .andExpect(jsonPath("$.fournisseurs[1].nom").value("B"))
                .andExpect(jsonPath("$.fournisseurs[1].totalEstime").value(300.0))
                .andExpect(jsonPath("$.fournisseurs[1].moinsCher").value(false))
                .andExpect(jsonPath("$.fournisseurs[1].partiel").value(true))
                .andExpect(jsonPath("$.fournisseurs[1].lignesCouvertes").value(1))
                .andExpect(jsonPath("$.fournisseurs[1].lignesSansPrix").value(1))
                .andExpect(jsonPath("$.fournisseurs[1].lignes[?(@.produitId == " + p2 + ")].source").value("INCONNU"))
                .andExpect(jsonPath("$.fournisseurs[1].lignes[1].montant").doesNotExist());
    }

    @Test
    void delaiMoyenSurLesCinqDerniersBons() throws Exception {
        long a = f.fournisseur("A");
        LocalDate[] envois = {LocalDate.of(2026, 10, 1), LocalDate.of(2026, 10, 20), LocalDate.of(2026, 11, 1),
                LocalDate.of(2026, 11, 10), LocalDate.of(2026, 11, 20), LocalDate.of(2026, 12, 1)};
        int[] delais = {10, 2, 2, 2, 2, 2};
        for (int i = 0; i < envois.length; i++) {
            long envoye = f.bonEnvoye("BC-H-" + i, a, envois[i], p1, 1);
            f.receptionSurBon(envoye, a, p1, envois[i].plusDays(delais[i]), 1, "100.00");
        }
        suggestion(bon(boites(p1, 1)))
                .andExpect(jsonPath(chez("A") + ".delaiJours").value(2.0))
                .andExpect(jsonPath(chez("A") + ".sourceDelai").value("HISTORIQUE"))
                .andExpect(jsonPath(chez("A") + ".derniereLivraison").value("2026-12-03"));
    }

    @Test
    void delaiHabituelSansHistorique() throws Exception {
        long c = f.fournisseur("C");
        f.delaiHabituel(c, 7);
        tarif(c, p1, "50.00");
        suggestion(bon(boites(p1, 1)))
                .andExpect(jsonPath(chez("C") + ".delaiJours").value(7.0))
                .andExpect(jsonPath(chez("C") + ".sourceDelai").value("HABITUEL"))
                .andExpect(jsonPath("$.fournisseurs[0].derniereLivraison").doesNotExist());
    }

    @Test
    void delaiInconnu() throws Exception {
        long d = f.fournisseur("D");
        tarif(d, p1, "50.00");
        suggestion(bon(boites(p1, 1)))
                .andExpect(jsonPath("$.fournisseurs[0].nom").value("D"))
                .andExpect(jsonPath("$.fournisseurs[0].delaiJours").doesNotExist())
                .andExpect(jsonPath("$.fournisseurs[0].sourceDelai").value("INCONNU"))
                .andExpect(jsonPath("$.fournisseurs[0].plusRapide").value(false));
    }

    @Test
    void plusRapideParmiCouvertureMax() throws Exception {
        long lent = f.fournisseur("Lent");
        long rapide = f.fournisseur("Rapide");
        f.delaiHabituel(lent, 5);
        f.delaiHabituel(rapide, 2);
        tarif(lent, p1, "50.00");
        tarif(rapide, p1, "70.00");
        suggestion(bon(boites(p1, 1)))
                .andExpect(jsonPath("$.fournisseurs[0].nom").value("Lent"))
                .andExpect(jsonPath("$.fournisseurs[0].moinsCher").value(true))
                .andExpect(jsonPath("$.fournisseurs[0].plusRapide").value(false))
                .andExpect(jsonPath("$.fournisseurs[1].nom").value("Rapide"))
                .andExpect(jsonPath("$.fournisseurs[1].moinsCher").value(false))
                .andExpect(jsonPath("$.fournisseurs[1].plusRapide").value(true));
    }

    @Test
    void fournisseursExclus() throws Exception {
        long actif = f.fournisseur("Actif");
        long inactif = f.fournisseur("Inactif");
        long horsSujet = f.fournisseur("HorsSujet");
        tarif(actif, p1, "50.00");
        tarif(inactif, p1, "40.00");
        tarif(horsSujet, p2, "30.00");
        f.desactiverFournisseur(inactif);
        suggestion(bon(boites(p1, 1)))
                .andExpect(jsonPath("$.fournisseurs.length()").value(1))
                .andExpect(jsonPath("$.fournisseurs[*].nom", hasItem("Actif")))
                .andExpect(jsonPath("$.fournisseurs[*].nom", not(hasItem("Inactif"))))
                .andExpect(jsonPath("$.fournisseurs[*].nom", not(hasItem("HorsSujet"))));
    }

    @Test
    void bonInconnu() throws Exception {
        mvc.perform(get("/api/bons-demande/999999/suggestion").with(users.consultation()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("BON_INTROUVABLE"));
    }
}
