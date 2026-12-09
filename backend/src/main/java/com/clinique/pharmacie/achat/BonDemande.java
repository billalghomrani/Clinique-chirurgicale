package com.clinique.pharmacie.achat;

import com.clinique.pharmacie.fournisseur.Fournisseur;
import com.clinique.pharmacie.utilisateur.AppUser;
import jakarta.persistence.CascadeType;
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
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

/** Bon de demande adressé à un fournisseur ; le numéro est celui que l'utilisateur a saisi. */
@Entity
@Table(name = "bon_demande")
public class BonDemande {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 40)
    private String numero;

    @Column(name = "date_bon", nullable = false)
    private LocalDate dateBon;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "fournisseur_id")
    private Fournisseur fournisseur;

    @Column(length = 2000)
    private String note;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private StatutBon statut = StatutBon.BROUILLON;

    @Column(name = "date_envoi")
    private LocalDate dateEnvoi;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "cree_par")
    private AppUser creePar;

    @Column(name = "cree_le", nullable = false)
    private Instant creeLe;

    @OneToMany(mappedBy = "bon", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("id")
    private List<LigneBonDemande> lignes = new ArrayList<>();

    protected BonDemande() {
    }

    BonDemande(AppUser creePar, Instant creeLe) {
        this.creePar = creePar;
        this.creeLe = creeLe;
    }

    void modifierEntete(String numero, LocalDate dateBon, Fournisseur fournisseur, String note) {
        this.numero = numero;
        this.dateBon = dateBon;
        this.fournisseur = fournisseur;
        this.note = note;
    }

    void choisirFournisseur(Fournisseur fournisseur) {
        this.fournisseur = fournisseur;
    }

    void viderLignes() {
        lignes.clear();
    }

    void ajouter(LigneBonDemande ligne) {
        lignes.add(ligne);
    }

    void envoyer(LocalDate aujourdhui) {
        this.statut = StatutBon.ENVOYE;
        this.dateEnvoi = aujourdhui;
    }

    void changerStatut(StatutBon statut) {
        this.statut = statut;
    }

    public Long getId() {
        return id;
    }

    public String getNumero() {
        return numero;
    }

    public LocalDate getDateBon() {
        return dateBon;
    }

    public Fournisseur getFournisseur() {
        return fournisseur;
    }

    public String getNote() {
        return note;
    }

    public StatutBon getStatut() {
        return statut;
    }

    public LocalDate getDateEnvoi() {
        return dateEnvoi;
    }

    public AppUser getCreePar() {
        return creePar;
    }

    public List<LigneBonDemande> getLignes() {
        return lignes;
    }
}
