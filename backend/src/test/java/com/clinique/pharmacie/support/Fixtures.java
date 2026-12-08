package com.clinique.pharmacie.support;

import java.math.BigDecimal;
import java.time.LocalDate;

import com.clinique.pharmacie.fournisseur.FournisseurService;
import com.clinique.pharmacie.fournisseur.FournisseurService.FournisseurRequest;
import com.clinique.pharmacie.produit.ProduitDtos.ProduitRequest;
import com.clinique.pharmacie.produit.ProduitService;
import com.clinique.pharmacie.structure.EmplacementRepository;
import com.clinique.pharmacie.structure.StructureService;
import com.clinique.pharmacie.utilisateur.Role;
import org.springframework.boot.test.context.TestComponent;
import org.springframework.jdbc.core.simple.JdbcClient;

/** Données de test réutilisables (produits, lots, emplacements, fournisseurs). */
@TestComponent
public class Fixtures {

    private final ProduitService produits;
    private final StructureService structure;
    private final FournisseurService fournisseurs;
    private final EmplacementRepository emplacements;
    private final JdbcClient jdbc;
    private final TestUsers users;

    public Fixtures(ProduitService produits, StructureService structure, FournisseurService fournisseurs,
            EmplacementRepository emplacements, JdbcClient jdbc, TestUsers users) {
        this.produits = produits;
        this.structure = structure;
        this.fournisseurs = fournisseurs;
        this.emplacements = emplacements;
        this.jdbc = jdbc;
        this.users = users;
    }

    public long categorie(String nom) {
        return jdbc.sql("select id from categorie where nom = ?").param(nom).query(Long.class).single();
    }

    public long produit(String code, String nom, int unitesParBoite, int seuilMin, String prixAchat) {
        return produits.creer(new ProduitRequest(code, nom, categorie("Consommable"), null, "pièce",
                unitesParBoite, seuilMin, new BigDecimal(prixAchat), new BigDecimal(prixAchat), null, null)).id();
    }

    public long produitAvecCode(String code, String nom, int unitesParBoite, String codeFabricant) {
        return produits.creer(new ProduitRequest(code, nom, categorie("Consommable"), null, "pièce",
                unitesParBoite, 0, new BigDecimal("1.00"), new BigDecimal("1.00"),
                java.util.List.of(codeFabricant), null)).id();
    }

    public void desactiverProduit(long produitId) {
        jdbc.sql("update produit set actif = false where id = ?").param(produitId).update();
    }

    public long lot(long produitId, String numero, LocalDate peremption, String prixUnitaire) {
        return jdbc.sql("insert into lot (produit_id, numero, date_peremption, prix_achat_unitaire) "
                        + "values (?, ?, ?, ?) returning id")
                .params(produitId, numero, peremption, new BigDecimal(prixUnitaire))
                .query(Long.class).single();
    }

    public long central() {
        return emplacements.central().getId();
    }

    public long satellite(String service, String unite) {
        long serviceId = structure.creerService(service).id();
        return structure.creerUnite(serviceId, unite).emplacementId();
    }

    public long fournisseur(String nom) {
        return fournisseurs.creer(new FournisseurRequest(nom, null, null, null, null, null)).id();
    }

    public long utilisateur() {
        return users.details("pharmacien", Role.PHARMACIEN).id();
    }

    public int stock(long lotId, long emplacementId) {
        return jdbc.sql("select coalesce(sum(quantite), 0) from stock where lot_id = ? and emplacement_id = ?")
                .params(lotId, emplacementId).query(Integer.class).single();
    }

    public long compter(String table) {
        return jdbc.sql("select count(*) from " + table).query(Long.class).single();
    }
}
