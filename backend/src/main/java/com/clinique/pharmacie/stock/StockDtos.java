package com.clinique.pharmacie.stock;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;

import com.clinique.pharmacie.structure.EmplacementType;

public final class StockDtos {

    private StockDtos() {
    }

    /** Situation d'un produit : quantités en unités de base, valeur au prix d'achat des lots. */
    public record StockProduitResponse(long produitId, String code, String nom, String uniteBase,
            long quantiteCentrale, long quantiteTransit, long quantiteTotale, BigDecimal valeurCentrale, LocalDate prochainePeremption,
            int seuilMin, boolean sousSeuil) {
    }

    /** Un lot présent dans un emplacement donné (« Ma pharmacie »). */
    public record LotEmplacementResponse(long produitId, String produitCode, String produitNom, String uniteBase,
            int unitesParBoite, long lotId, String numeroLot, LocalDate datePeremption, int quantite,
            String formeDosage, boolean bloque) {
    }

    public record StockLotResponse(long lotId, String numeroLot, LocalDate datePeremption, long emplacementId,
            String emplacementNom, EmplacementType emplacementType, int quantite, BigDecimal prixAchatUnitaire,
            boolean bloque, String motifBlocage) {
    }

    public record MouvementResponse(long id, OffsetDateTime date, MouvementType type, long produitId,
            String produitCode, String produitNom, long lotId, String numeroLot, int quantite, String sourceNom,
            String destinationNom, String utilisateur, String documentType, Long documentId) {
    }
}
