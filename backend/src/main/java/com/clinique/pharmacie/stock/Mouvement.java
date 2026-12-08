package com.clinique.pharmacie.stock;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.Immutable;

/** Mouvement de stock. Une fois écrit, il n'est jamais modifié ni supprimé (garanti aussi par la base). */
@Entity
@Immutable
@Table(name = "mouvement")
public class Mouvement {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private MouvementType type;

    @Column(name = "lot_id", nullable = false)
    private long lotId;

    @Column(nullable = false)
    private int quantite;

    @Column(name = "source_id")
    private Long sourceId;

    @Column(name = "destination_id")
    private Long destinationId;

    @Column(name = "document_type", length = 30)
    private String documentType;

    @Column(name = "document_id")
    private Long documentId;

    @Column(name = "utilisateur_id", nullable = false)
    private long utilisateurId;

    @Column(name = "date_mouvement", nullable = false)
    private Instant dateMouvement;

    protected Mouvement() {
    }

    Mouvement(MouvementCommand cmd, long utilisateurId, Instant dateMouvement) {
        this.type = cmd.type();
        this.lotId = cmd.lotId();
        this.quantite = cmd.quantite();
        this.sourceId = cmd.sourceId();
        this.destinationId = cmd.destinationId();
        this.documentType = cmd.documentType();
        this.documentId = cmd.documentId();
        this.utilisateurId = utilisateurId;
        this.dateMouvement = dateMouvement;
    }

    public Long getId() {
        return id;
    }

    public MouvementType getType() {
        return type;
    }

    public long getLotId() {
        return lotId;
    }

    public int getQuantite() {
        return quantite;
    }

    public Long getSourceId() {
        return sourceId;
    }

    public Long getDestinationId() {
        return destinationId;
    }

    public Instant getDateMouvement() {
        return dateMouvement;
    }
}
