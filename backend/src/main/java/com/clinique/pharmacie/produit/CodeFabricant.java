package com.clinique.pharmacie.produit;

import com.clinique.pharmacie.code.CodeFabricantType;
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

/** Code-barres du fabricant, normalisé (GTIN-14, clé HIBC ou code brut). */
@Entity
@Table(name = "code_fabricant")
public class CodeFabricant {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "produit_id")
    private Produit produit;

    @Column(nullable = false, unique = true, length = 80)
    private String code;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private CodeFabricantType type;

    protected CodeFabricant() {
    }

    CodeFabricant(Produit produit, String code, CodeFabricantType type) {
        this.produit = produit;
        this.code = code;
        this.type = type;
    }

    public Long getId() {
        return id;
    }

    public Produit getProduit() {
        return produit;
    }

    public String getCode() {
        return code;
    }

    public CodeFabricantType getType() {
        return type;
    }
}
