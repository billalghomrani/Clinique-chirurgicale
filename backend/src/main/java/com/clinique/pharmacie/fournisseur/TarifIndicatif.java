package com.clinique.pharmacie.fournisseur;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.time.Instant;

/** Prix approximatif d'une boîte d'un produit chez un fournisseur (catalogue, devis). */
@Entity
@Table(name = "tarif_indicatif")
class TarifIndicatif {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "fournisseur_id", nullable = false)
    private long fournisseurId;

    @Column(name = "produit_id", nullable = false)
    private long produitId;

    @Column(name = "prix_boite", nullable = false, precision = 14, scale = 2)
    private BigDecimal prixBoite;

    @Column(name = "modifie_le", nullable = false)
    private Instant modifieLe;

    protected TarifIndicatif() {
    }

    TarifIndicatif(long fournisseurId, long produitId) {
        this.fournisseurId = fournisseurId;
        this.produitId = produitId;
    }

    void changerPrix(BigDecimal prixBoite, Instant maintenant) {
        this.prixBoite = prixBoite;
        this.modifieLe = maintenant;
    }
}
