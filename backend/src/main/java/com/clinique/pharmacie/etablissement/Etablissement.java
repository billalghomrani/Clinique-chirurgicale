package com.clinique.pharmacie.etablissement;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

/** Identité de l'établissement : une seule ligne (id = 1), créée par la migration V7. */
@Entity
@Table(name = "etablissement")
public class Etablissement {

    static final short ID = 1;

    @Id
    private Short id;

    @Column(name = "nom_fr", nullable = false, length = 200)
    private String nomFr;

    @Column(name = "nom_ar", nullable = false, length = 200)
    private String nomAr;

    @Column(name = "nom_court", nullable = false, length = 60)
    private String nomCourt;

    @Column(length = 200)
    private String activite;

    @Column(length = 300)
    private String adresse;

    @Column(length = 200)
    private String telephones;

    @Column(length = 120)
    private String email;

    @Column(name = "registre_commerce", length = 60)
    private String registreCommerce;

    @Column(length = 40)
    private String nif;

    @Column(length = 40)
    private String nis;

    @Column(length = 40)
    private String article;

    @Column(length = 60)
    private String rib;

    /** PNG déjà redimensionné ; {@code null} tant que l'administrateur n'a pas envoyé de logo. */
    @Column
    private byte[] logo;

    @Column(name = "logo_version", nullable = false)
    private int logoVersion;

    @Column(name = "modifie_le", nullable = false)
    private Instant modifieLe;

    protected Etablissement() {
    }

    void modifier(String nomFr, String nomAr, String nomCourt, String activite, String adresse, String telephones,
            String email, String registreCommerce, String nif, String nis, String article, String rib,
            Instant maintenant) {
        this.nomFr = nomFr;
        this.nomAr = nomAr;
        this.nomCourt = nomCourt;
        this.activite = activite;
        this.adresse = adresse;
        this.telephones = telephones;
        this.email = email;
        this.registreCommerce = registreCommerce;
        this.nif = nif;
        this.nis = nis;
        this.article = article;
        this.rib = rib;
        this.modifieLe = maintenant;
    }

    void changerLogo(byte[] png, Instant maintenant) {
        this.logo = png;
        this.logoVersion++;
        this.modifieLe = maintenant;
    }

    public String getNomFr() {
        return nomFr;
    }

    public String getNomAr() {
        return nomAr;
    }

    public String getNomCourt() {
        return nomCourt;
    }

    public String getActivite() {
        return activite;
    }

    public String getAdresse() {
        return adresse;
    }

    public String getTelephones() {
        return telephones;
    }

    public String getEmail() {
        return email;
    }

    public String getRegistreCommerce() {
        return registreCommerce;
    }

    public String getNif() {
        return nif;
    }

    public String getNis() {
        return nis;
    }

    public String getArticle() {
        return article;
    }

    public String getRib() {
        return rib;
    }

    public byte[] getLogo() {
        return logo;
    }

    public int getLogoVersion() {
        return logoVersion;
    }
}
