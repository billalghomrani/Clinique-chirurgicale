package com.clinique.pharmacie.reception;

import java.math.BigDecimal;

import com.clinique.pharmacie.produit.Produit;
import com.clinique.pharmacie.stock.Lot;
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

/** Ligne de réception : un lot d'un produit, quantité en unités de base et prix d'achat par unité. */
@Entity
@Table(name = "ligne_reception")
public class LigneReception {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "reception_id")
    private Reception reception;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "produit_id")
    private Produit produit;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "lot_id")
    private Lot lot;

    @Column(name = "quantite_unites", nullable = false)
    private int quantiteUnites;

    @Column(name = "prix_achat_unitaire", nullable = false, precision = 14, scale = 4)
    private BigDecimal prixAchatUnitaire;

    @Enumerated(EnumType.STRING)
    @Column(name = "code_source", nullable = false, length = 20)
    private CodeSource codeSource;

    @Column(name = "etiquettes_requises", nullable = false)
    private boolean etiquettesRequises;

    protected LigneReception() {
    }

    LigneReception(Reception reception, Produit produit, Lot lot, int quantiteUnites, BigDecimal prixAchatUnitaire,
            CodeSource codeSource) {
        this.reception = reception;
        this.produit = produit;
        this.lot = lot;
        this.quantiteUnites = quantiteUnites;
        this.prixAchatUnitaire = prixAchatUnitaire;
        this.codeSource = codeSource;
        this.etiquettesRequises = codeSource.etiquettesRequises();
    }

    public Long getId() {
        return id;
    }

    public Produit getProduit() {
        return produit;
    }

    public Lot getLot() {
        return lot;
    }

    public int getQuantiteUnites() {
        return quantiteUnites;
    }

    public BigDecimal getPrixAchatUnitaire() {
        return prixAchatUnitaire;
    }

    public CodeSource getCodeSource() {
        return codeSource;
    }

    public boolean isEtiquettesRequises() {
        return etiquettesRequises;
    }
}
