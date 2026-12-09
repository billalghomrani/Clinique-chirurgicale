package com.clinique.pharmacie.demande;

import java.time.Instant;

import com.clinique.pharmacie.stock.Lot;
import com.clinique.pharmacie.utilisateur.AppUser;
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

/**
 * Un lot envoyé pour une ligne de demande : quantité envoyée, puis quantité reçue par la pharmacie satellite
 * et, en cas d'écart, son motif et son règlement par le pharmacien.
 */
@Entity
@Table(name = "ligne_envoi")
public class LigneEnvoi {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "demande_id")
    private Demande demande;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "ligne_demande_id")
    private LigneDemande ligneDemande;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "lot_id")
    private Lot lot;

    @Column(name = "quantite_envoyee", nullable = false)
    private int quantiteEnvoyee;

    @Column(name = "quantite_recue")
    private Integer quantiteRecue;

    @Enumerated(EnumType.STRING)
    @Column(length = 20)
    private MotifReception motif;

    @Column(name = "motif_texte", length = 300)
    private String motifTexte;

    @Enumerated(EnumType.STRING)
    @Column(length = 20)
    private TraitementEcart traitement;

    @Column(name = "traitement_motif", length = 300)
    private String traitementMotif;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "traite_par")
    private AppUser traitePar;

    @Column(name = "traite_le")
    private Instant traiteLe;

    protected LigneEnvoi() {
    }

    LigneEnvoi(Demande demande, LigneDemande ligneDemande, Lot lot, int quantiteEnvoyee) {
        this.demande = demande;
        this.ligneDemande = ligneDemande;
        this.lot = lot;
        this.quantiteEnvoyee = quantiteEnvoyee;
    }

    /** Quantité reçue par la pharmacie satellite ; le motif n'a de sens que si elle est inférieure à l'envoyé. */
    void recevoir(int quantite, MotifReception motif, String motifTexte) {
        this.quantiteRecue = quantite;
        this.motif = motif;
        this.motifTexte = motifTexte;
    }

    /** Écart non encore traité : reçu en quantité inférieure à l'envoyé. */
    boolean ecartATraiter() {
        return quantiteRecue != null && quantiteRecue < quantiteEnvoyee && traitement == null;
    }

    void traiter(TraitementEcart traitement, String motif, AppUser pharmacien, Instant maintenant) {
        this.traitement = traitement;
        this.traitementMotif = motif;
        this.traitePar = pharmacien;
        this.traiteLe = maintenant;
    }

    public Long getId() {
        return id;
    }

    public Demande getDemande() {
        return demande;
    }

    public LigneDemande getLigneDemande() {
        return ligneDemande;
    }

    public Lot getLot() {
        return lot;
    }

    public int getQuantiteEnvoyee() {
        return quantiteEnvoyee;
    }

    public Integer getQuantiteRecue() {
        return quantiteRecue;
    }

    public MotifReception getMotif() {
        return motif;
    }

    public String getMotifTexte() {
        return motifTexte;
    }

    public TraitementEcart getTraitement() {
        return traitement;
    }

    public String getTraitementMotif() {
        return traitementMotif;
    }

    public AppUser getTraitePar() {
        return traitePar;
    }

    public Instant getTraiteLe() {
        return traiteLe;
    }
}
