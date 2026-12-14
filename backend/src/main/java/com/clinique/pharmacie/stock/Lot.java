package com.clinique.pharmacie.stock;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

import com.clinique.pharmacie.produit.Produit;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

/**
 * Lot d'un produit : numéro (normalisé en majuscules) et date de péremption.
 * Le prix d'achat unitaire est le prix moyen pondéré des réceptions du lot, par unité de base.
 */
@Entity
@Table(name = "lot")
public class Lot {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "produit_id")
    private Produit produit;

    @Column(nullable = false, length = 40)
    private String numero;

    @Column(name = "date_peremption", nullable = false)
    private LocalDate datePeremption;

    @Column(name = "prix_achat_unitaire", nullable = false, precision = 14, scale = 4)
    private BigDecimal prixAchatUnitaire;

    /** Lot bloqué (rappel, doute qualité) : ni envoyé, ni remis, ni libéré de quarantaine. */
    @Column(nullable = false)
    private boolean bloque;

    @Column(name = "motif_blocage", length = 255)
    private String motifBlocage;

    @Column(name = "bloque_par")
    private Long bloquePar;

    @Column(name = "bloque_le")
    private Instant bloqueLe;

    protected Lot() {
    }

    Lot(Produit produit, String numero, LocalDate datePeremption, BigDecimal prixAchatUnitaire) {
        this.produit = produit;
        this.numero = numero;
        this.datePeremption = datePeremption;
        this.prixAchatUnitaire = prixAchatUnitaire;
    }

    public Long getId() {
        return id;
    }

    public Produit getProduit() {
        return produit;
    }

    public String getNumero() {
        return numero;
    }

    public LocalDate getDatePeremption() {
        return datePeremption;
    }

    public BigDecimal getPrixAchatUnitaire() {
        return prixAchatUnitaire;
    }

    void setPrixAchatUnitaire(BigDecimal prixAchatUnitaire) {
        this.prixAchatUnitaire = prixAchatUnitaire;
    }

    public boolean isBloque() {
        return bloque;
    }

    public String getMotifBlocage() {
        return motifBlocage;
    }

    public void bloquer(String motif, long utilisateurId, Instant quand) {
        this.bloque = true;
        this.motifBlocage = motif;
        this.bloquePar = utilisateurId;
        this.bloqueLe = quand;
    }

    public void debloquer() {
        this.bloque = false;
        this.motifBlocage = null;
        this.bloquePar = null;
        this.bloqueLe = null;
    }
}
