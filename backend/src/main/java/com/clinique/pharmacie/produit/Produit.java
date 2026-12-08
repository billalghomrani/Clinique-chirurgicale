package com.clinique.pharmacie.produit;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import com.clinique.pharmacie.categorie.Categorie;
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
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;

/** Fiche produit. Les prix sont exprimés par unité de base (pièce, ampoule…). */
@Entity
@Table(name = "produit")
public class Produit {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 40)
    private String code;

    @Column(nullable = false, length = 200)
    private String nom;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "categorie_id")
    private Categorie categorie;

    @Column(name = "forme_dosage", length = 100)
    private String formeDosage;

    @Column(name = "unite_base", nullable = false, length = 30)
    private String uniteBase;

    @Column(name = "unites_par_boite", nullable = false)
    private int unitesParBoite;

    @Column(name = "seuil_min", nullable = false)
    private int seuilMin;

    @Column(name = "prix_achat", nullable = false, precision = 12, scale = 2)
    private BigDecimal prixAchat;

    @Column(name = "prix_usage", nullable = false, precision = 12, scale = 2)
    private BigDecimal prixUsage;

    @Column(nullable = false)
    private boolean actif = true;

    @Column(name = "modifie_le", nullable = false)
    private Instant modifieLe = Instant.now();

    @OneToMany(mappedBy = "produit", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("id")
    private List<CodeFabricant> codesFabricant = new ArrayList<>();

    protected Produit() {
    }

    public Produit(String code) {
        this.code = code;
    }

    @PreUpdate
    void horodater() {
        modifieLe = Instant.now();
    }

    void modifier(String nom, Categorie categorie, String formeDosage, String uniteBase, int unitesParBoite,
            int seuilMin, BigDecimal prixAchat, BigDecimal prixUsage) {
        this.nom = nom;
        this.categorie = categorie;
        this.formeDosage = formeDosage;
        this.uniteBase = uniteBase;
        this.unitesParBoite = unitesParBoite;
        this.seuilMin = seuilMin;
        this.prixAchat = prixAchat;
        this.prixUsage = prixUsage;
    }

    CodeFabricant ajouterCode(String code, com.clinique.pharmacie.code.CodeFabricantType type) {
        CodeFabricant c = new CodeFabricant(this, code, type);
        codesFabricant.add(c);
        return c;
    }

    public Long getId() {
        return id;
    }

    public String getCode() {
        return code;
    }

    void setCode(String code) {
        this.code = code;
    }

    public String getNom() {
        return nom;
    }

    public Categorie getCategorie() {
        return categorie;
    }

    public String getFormeDosage() {
        return formeDosage;
    }

    public String getUniteBase() {
        return uniteBase;
    }

    public int getUnitesParBoite() {
        return unitesParBoite;
    }

    public int getSeuilMin() {
        return seuilMin;
    }

    public BigDecimal getPrixAchat() {
        return prixAchat;
    }

    public BigDecimal getPrixUsage() {
        return prixUsage;
    }

    public boolean isActif() {
        return actif;
    }

    void setActif(boolean actif) {
        this.actif = actif;
    }

    public List<CodeFabricant> getCodesFabricant() {
        return codesFabricant;
    }
}
