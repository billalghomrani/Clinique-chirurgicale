package com.clinique.pharmacie.support;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import com.clinique.pharmacie.demande.DemandeDtos.AccordRequest;
import com.clinique.pharmacie.demande.DemandeDtos.DemandeRequest;
import com.clinique.pharmacie.demande.DemandeDtos.LigneDemandeRequest;
import com.clinique.pharmacie.demande.DemandeDtos.ValiderRequest;
import com.clinique.pharmacie.demande.DemandeService;
import com.clinique.pharmacie.demande.ExpeditionService;
import com.clinique.pharmacie.demande.DemandeDtos.ExpedierRequest;
import com.clinique.pharmacie.demande.DemandeDtos.LigneExpeditionRequest;
import com.clinique.pharmacie.stock.MouvementCommand;
import com.clinique.pharmacie.stock.MouvementType;
import com.clinique.pharmacie.stock.StockService;
import com.clinique.pharmacie.utilisateur.AppUserDetails;
import com.clinique.pharmacie.achat.BonDemandeService;
import com.clinique.pharmacie.achat.BonDemandeDtos.BonRequest;
import com.clinique.pharmacie.achat.BonDemandeDtos.LigneBonRequest;
import com.clinique.pharmacie.reception.CodeSource;
import com.clinique.pharmacie.reception.ModeQuantite;
import com.clinique.pharmacie.reception.ReceptionDtos.CreerReceptionRequest;
import com.clinique.pharmacie.reception.ReceptionDtos.LigneRequest;
import com.clinique.pharmacie.reception.ReceptionService;

import com.clinique.pharmacie.fournisseur.FournisseurService;
import com.clinique.pharmacie.fournisseur.FournisseurService.FournisseurRequest;
import com.clinique.pharmacie.produit.ProduitDtos.ProduitRequest;
import com.clinique.pharmacie.produit.ProduitService;
import com.clinique.pharmacie.structure.EmplacementRepository;
import com.clinique.pharmacie.structure.StructureService;
import com.clinique.pharmacie.utilisateur.Role;
import jakarta.persistence.EntityManager;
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
    private final EntityManager entityManager;
    private final BonDemandeService bons;
    private final ReceptionService receptions;
    private final DemandeService demandes;
    private final StockService stock;
    private final ExpeditionService expedition;

    public Fixtures(ProduitService produits, StructureService structure, FournisseurService fournisseurs,
            EmplacementRepository emplacements, JdbcClient jdbc, TestUsers users, EntityManager entityManager,
            BonDemandeService bons, ReceptionService receptions, DemandeService demandes, StockService stock,
            ExpeditionService expedition) {
        this.expedition = expedition;
        this.demandes = demandes;
        this.stock = stock;
        this.entityManager = entityManager;
        this.bons = bons;
        this.receptions = receptions;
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
        sql("update produit set actif = false where id = ?", produitId);
    }

    public void desactiverFournisseur(long fournisseurId) {
        sql("update fournisseur set actif = false where id = ?", fournisseurId);
    }

    public void delaiHabituel(long fournisseurId, int jours) {
        sql("update fournisseur set delai_habituel_jours = ? where id = ?", jours, fournisseurId);
    }

    /** SQL direct, en vidant le cache JPA de la transaction de test pour que les services relisent la base. */
    private void sql(String requete, Object... params) {
        entityManager.flush();
        jdbc.sql(requete).params(params).update();
        entityManager.clear();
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
        return fournisseurs.creer(new FournisseurRequest(nom, null, null, null, null, null, null)).id();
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

    /** Brouillon d'une ligne en boîtes ; {@code fournisseurId} peut être nul. */
    public long bon(String numero, Long fournisseurId, long produitId, int boites) {
        return bons.creer(new BonRequest(numero, LocalDate.of(2026, 12, 1), fournisseurId, null,
                List.of(new LigneBonRequest(produitId, ModeQuantite.BOITE, boites))), utilisateur()).id();
    }

    /** Bon envoyé au fournisseur, avec une date d'envoi passée choisie (pour l'historique des délais). */
    public long bonEnvoye(String numero, long fournisseurId, LocalDate dateEnvoi, long produitId, int boites) {
        long id = bon(numero, fournisseurId, produitId, boites);
        bons.envoyer(id);
        sql("update bon_demande set date_envoi = ?, date_bon = ? where id = ?", dateEnvoi, dateEnvoi, id);
        return id;
    }

    /** Livraison d'une ligne rattachée au bon, lot {@code L-<date>} ; renvoie l'id de la réception. */
    public long receptionSurBon(long bonId, long fournisseurId, long produitId, LocalDate date, int boites,
            String prixBoite) {
        return receptions.creer(new CreerReceptionRequest(fournisseurId, null, date,
                List.of(new LigneRequest(produitId, "L-" + date, LocalDate.of(2028, 1, 31), ModeQuantite.BOITE, boites,
                        new BigDecimal(prixBoite), CodeSource.GS1_AVEC_LOT)), bonId), utilisateur()).id();
    }

    /** Entrée de {@code unites} du lot à la pharmacie centrale (mouvement RECEPTION). */
    public void stockCentral(long lotId, int unites) {
        stock.enregistrer(new MouvementCommand(MouvementType.RECEPTION, lotId, unites, null, central(), null, null),
                utilisateur());
    }

    /** Demande d'une ligne créée puis envoyée par le compte de la pharmacie satellite ; renvoie son id. */
    public long demandeEnvoyee(long emplacementId, long produitId, int unites) {
        AppUserDetails u = users.detailsSatellite(emplacementId);
        long id = demandes.creer(new DemandeRequest(false, null, List.of(new LigneDemandeRequest(produitId, unites))),
                u).id();
        demandes.envoyer(id, u);
        return id;
    }

    /** Demande envoyée puis validée par le pharmacien telle que demandée ; renvoie son id. */
    public long demandeValidee(long emplacementId, long produitId, int unites) {
        long id = demandeEnvoyee(emplacementId, produitId, unites);
        AppUserDetails pharmacien = users.details("pharmacien", Role.PHARMACIEN);
        long ligne = demandes.detail(id, pharmacien).lignes().get(0).id();
        demandes.valider(id, new ValiderRequest(List.of(new AccordRequest(ligne, unites, null, null))), pharmacien);
        return id;
    }

    /** Demande validée puis expédiée en entier depuis le lot {@code lotId} (qui doit être en centrale). */
    public long demandeExpediee(long emplacementId, long produitId, long lotId, int unites) {
        long id = demandeValidee(emplacementId, produitId, unites);
        AppUserDetails pharmacien = users.details("pharmacien", Role.PHARMACIEN);
        long ligne = demandes.detail(id, pharmacien).lignes().get(0).id();
        expedition.expedier(id, new ExpedierRequest(List.of(new LigneExpeditionRequest(ligne, lotId, unites))),
                pharmacien);
        return id;
    }
}
