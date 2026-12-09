package com.clinique.pharmacie.demande;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

import com.clinique.pharmacie.structure.Emplacement;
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

/** Demande d'une pharmacie satellite à la pharmacie centrale ; quantités en unités de base. */
@Entity
@Table(name = "demande")
public class Demande {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 20)
    private String numero;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "emplacement_id")
    private Emplacement emplacement;

    @Column(nullable = false)
    private boolean urgent;

    @Column(length = 1000)
    private String note;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private StatutDemande statut = StatutDemande.BROUILLON;

    @Column(name = "motif_refus", length = 500)
    private String motifRefus;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "cree_par")
    private AppUser creePar;

    @Column(name = "cree_le", nullable = false)
    private Instant creeLe;

    @Column(name = "envoyee_le")
    private Instant envoyeeLe;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "validee_par")
    private AppUser valideePar;

    @Column(name = "validee_le")
    private Instant valideeLe;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "expediee_par")
    private AppUser expedieePar;

    @Column(name = "expediee_le")
    private Instant expedieeLe;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "recue_par")
    private AppUser recuePar;

    @Column(name = "recue_le")
    private Instant recueLe;

    @Column(name = "cloturee_le")
    private Instant clotureeLe;

    @OneToMany(mappedBy = "demande", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("id")
    private List<LigneDemande> lignes = new ArrayList<>();

    /** Pour lire les envois à jour dans une transaction qui en ajoute, passer par LigneEnvoiRepository. */
    @OneToMany(mappedBy = "demande")
    @OrderBy("id")
    private List<LigneEnvoi> envois = new ArrayList<>();

    protected Demande() {
    }

    Demande(String numero, Emplacement emplacement, AppUser creePar, Instant creeLe) {
        this.numero = numero;
        this.emplacement = emplacement;
        this.creePar = creePar;
        this.creeLe = creeLe;
    }

    void modifierEntete(boolean urgent, String note) {
        this.urgent = urgent;
        this.note = note;
    }

    void viderLignes() {
        lignes.clear();
    }

    void ajouter(LigneDemande ligne) {
        lignes.add(ligne);
    }

    void envoyer(Instant maintenant) {
        this.statut = StatutDemande.ENVOYEE;
        this.envoyeeLe = maintenant;
    }

    void annuler() {
        this.statut = StatutDemande.ANNULEE;
    }

    void valider(AppUser pharmacien, Instant maintenant) {
        this.statut = StatutDemande.VALIDEE;
        this.valideePar = pharmacien;
        this.valideeLe = maintenant;
    }

    void expedier(AppUser preparateur, Instant maintenant) {
        this.statut = StatutDemande.EXPEDIEE;
        this.expedieePar = preparateur;
        this.expedieeLe = maintenant;
    }

    /** {@code avecEcart} : au moins un lot reçu en quantité inférieure à l'envoyé. */
    void recevoir(AppUser receptionnaire, Instant maintenant, boolean avecEcart) {
        this.statut = avecEcart ? StatutDemande.RECUE_ECART : StatutDemande.RECUE;
        this.recuePar = receptionnaire;
        this.recueLe = maintenant;
    }

    void cloturer(Instant maintenant) {
        this.statut = StatutDemande.CLOTUREE;
        this.clotureeLe = maintenant;
    }

    void refuser(String motif) {
        this.statut = StatutDemande.REFUSEE;
        this.motifRefus = motif;
    }

    public Long getId() {
        return id;
    }

    public String getNumero() {
        return numero;
    }

    public Emplacement getEmplacement() {
        return emplacement;
    }

    public boolean isUrgent() {
        return urgent;
    }

    public String getNote() {
        return note;
    }

    public StatutDemande getStatut() {
        return statut;
    }

    public String getMotifRefus() {
        return motifRefus;
    }

    public AppUser getCreePar() {
        return creePar;
    }

    public Instant getCreeLe() {
        return creeLe;
    }

    public Instant getEnvoyeeLe() {
        return envoyeeLe;
    }

    public AppUser getValideePar() {
        return valideePar;
    }

    public Instant getValideeLe() {
        return valideeLe;
    }

    public AppUser getExpedieePar() {
        return expedieePar;
    }

    public Instant getExpedieeLe() {
        return expedieeLe;
    }

    public AppUser getRecuePar() {
        return recuePar;
    }

    public Instant getRecueLe() {
        return recueLe;
    }

    public Instant getClotureeLe() {
        return clotureeLe;
    }

    public List<LigneDemande> getLignes() {
        return lignes;
    }

    public List<LigneEnvoi> getEnvois() {
        return envois;
    }
}
