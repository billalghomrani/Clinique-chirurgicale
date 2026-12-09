package com.clinique.pharmacie.demande;

import com.clinique.pharmacie.produit.Produit;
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

/** Ligne d'une demande : un produit, la quantité demandée et, après validation, la quantité accordée. */
@Entity
@Table(name = "ligne_demande")
public class LigneDemande {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "demande_id")
    private Demande demande;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "produit_id")
    private Produit produit;

    @Column(name = "quantite_demandee", nullable = false)
    private int quantiteDemandee;

    @Column(name = "quantite_accordee")
    private Integer quantiteAccordee;

    @Enumerated(EnumType.STRING)
    @Column(length = 20)
    private MotifAccord motif;

    @Column(name = "motif_texte", length = 300)
    private String motifTexte;

    protected LigneDemande() {
    }

    LigneDemande(Demande demande, Produit produit, int quantiteDemandee) {
        this.demande = demande;
        this.produit = produit;
        this.quantiteDemandee = quantiteDemandee;
    }

    /** Quantité accordée par le pharmacien ; le motif n'a de sens que si elle est inférieure à la demande. */
    void accorder(int quantite, MotifAccord motif, String motifTexte) {
        this.quantiteAccordee = quantite;
        this.motif = motif;
        this.motifTexte = motifTexte;
    }

    /**
     * À la confirmation de l'envoi, ce qui n'a pas pu être préparé est annulé : l'accord descend à la quantité
     * réellement envoyée, avec le motif « Stock insuffisant » si le pharmacien n'en avait pas donné.
     */
    void ajusterAuPrepare(int prepare) {
        this.quantiteAccordee = prepare;
        if (this.motif == null) {
            this.motif = MotifAccord.STOCK_INSUFFISANT;
        }
    }

    public Long getId() {
        return id;
    }

    public Demande getDemande() {
        return demande;
    }

    public Produit getProduit() {
        return produit;
    }

    public int getQuantiteDemandee() {
        return quantiteDemandee;
    }

    public Integer getQuantiteAccordee() {
        return quantiteAccordee;
    }

    public MotifAccord getMotif() {
        return motif;
    }

    public String getMotifTexte() {
        return motifTexte;
    }
}
