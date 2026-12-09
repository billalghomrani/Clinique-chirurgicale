package com.clinique.pharmacie.achat;

import com.clinique.pharmacie.produit.Produit;
import com.clinique.pharmacie.reception.ModeQuantite;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

/** Ligne d'un bon : un produit, sa quantité saisie (boîtes ou unités) et son équivalent en unités de base. */
@Entity
@Table(name = "ligne_bon_demande")
public class LigneBonDemande {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "bon_demande_id")
    private BonDemande bon;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "produit_id")
    private Produit produit;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private ModeQuantite mode;

    @Column(nullable = false)
    private int quantite;

    @Column(name = "quantite_unites", nullable = false)
    private int quantiteUnites;

    protected LigneBonDemande() {
    }

    LigneBonDemande(BonDemande bon, Produit produit, ModeQuantite mode, int quantite, int quantiteUnites) {
        this.bon = bon;
        this.produit = produit;
        this.mode = mode;
        this.quantite = quantite;
        this.quantiteUnites = quantiteUnites;
    }

    public Long getId() {
        return id;
    }

    public Produit getProduit() {
        return produit;
    }

    public ModeQuantite getMode() {
        return mode;
    }

    public int getQuantite() {
        return quantite;
    }

    public int getQuantiteUnites() {
        return quantiteUnites;
    }
}
