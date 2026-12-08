package com.clinique.pharmacie.reception;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import com.clinique.pharmacie.fournisseur.Fournisseur;
import com.clinique.pharmacie.utilisateur.AppUser;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;

/** Réception d'une livraison fournisseur au stock central. */
@Entity
@Table(name = "reception")
public class Reception {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 20)
    private String numero;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "fournisseur_id")
    private Fournisseur fournisseur;

    @Column(name = "numero_bl", length = 60)
    private String numeroBl;

    @Column(name = "date_reception", nullable = false)
    private LocalDate dateReception;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "utilisateur_id")
    private AppUser utilisateur;

    @OneToMany(mappedBy = "reception", cascade = CascadeType.ALL)
    @OrderBy("id")
    private List<LigneReception> lignes = new ArrayList<>();

    protected Reception() {
    }

    Reception(String numero, Fournisseur fournisseur, String numeroBl, LocalDate dateReception, AppUser utilisateur) {
        this.numero = numero;
        this.fournisseur = fournisseur;
        this.numeroBl = numeroBl;
        this.dateReception = dateReception;
        this.utilisateur = utilisateur;
    }

    void ajouter(LigneReception ligne) {
        lignes.add(ligne);
    }

    public Long getId() {
        return id;
    }

    public String getNumero() {
        return numero;
    }

    public Fournisseur getFournisseur() {
        return fournisseur;
    }

    public String getNumeroBl() {
        return numeroBl;
    }

    public LocalDate getDateReception() {
        return dateReception;
    }

    public AppUser getUtilisateur() {
        return utilisateur;
    }

    public List<LigneReception> getLignes() {
        return lignes;
    }
}
