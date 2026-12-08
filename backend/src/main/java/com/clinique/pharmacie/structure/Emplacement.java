package com.clinique.pharmacie.structure;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;

/** Lieu où se trouve du stock : la pharmacie centrale ou la pharmacie d'une unité. */
@Entity
@Table(name = "emplacement")
public class Emplacement {

    public static final String SEPARATEUR = " – ";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private EmplacementType type;

    @OneToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "unite_id")
    private Unite unite;

    @Column(nullable = false, length = 220)
    private String nom;

    @Column(nullable = false)
    private boolean actif = true;

    protected Emplacement() {
    }

    static Emplacement satellite(Unite unite) {
        Emplacement e = new Emplacement();
        e.type = EmplacementType.SATELLITE;
        e.unite = unite;
        e.synchroniser();
        return e;
    }

    /** Recalcule le nom et l'état à partir du service et de l'unité. */
    void synchroniser() {
        ServiceHospitalier service = unite.getService();
        this.nom = service.getNom() + SEPARATEUR + unite.getNom();
        this.actif = service.isActif() && unite.isActif();
    }

    public Long getId() {
        return id;
    }

    public EmplacementType getType() {
        return type;
    }

    public Unite getUnite() {
        return unite;
    }

    public String getNom() {
        return nom;
    }

    public boolean isActif() {
        return actif;
    }
}
