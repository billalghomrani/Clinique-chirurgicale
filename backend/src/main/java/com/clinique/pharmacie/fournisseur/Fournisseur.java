package com.clinique.pharmacie.fournisseur;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "fournisseur")
public class Fournisseur {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 200)
    private String nom;

    @Column(length = 50)
    private String telephone;

    @Column(length = 300)
    private String adresse;

    @Column(name = "registre_commerce", length = 60)
    private String registreCommerce;

    @Column
    private String notes;

    @Column(nullable = false)
    private boolean actif = true;

    protected Fournisseur() {
    }

    public Fournisseur(String nom) {
        this.nom = nom;
    }

    void modifier(String nom, String telephone, String adresse, String registreCommerce, String notes) {
        this.nom = nom;
        this.telephone = telephone;
        this.adresse = adresse;
        this.registreCommerce = registreCommerce;
        this.notes = notes;
    }

    public Long getId() {
        return id;
    }

    public String getNom() {
        return nom;
    }

    public String getTelephone() {
        return telephone;
    }

    public String getAdresse() {
        return adresse;
    }

    public String getRegistreCommerce() {
        return registreCommerce;
    }

    public String getNotes() {
        return notes;
    }

    public boolean isActif() {
        return actif;
    }

    public void setActif(boolean actif) {
        this.actif = actif;
    }
}
