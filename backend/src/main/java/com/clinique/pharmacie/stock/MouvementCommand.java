package com.clinique.pharmacie.stock;

/**
 * Demande de mouvement : {@code quantite} unités de base du lot quittent {@code sourceId} (si non nul)
 * et arrivent à {@code destinationId} (si non nul).
 *
 * @param documentType type du document à l'origine du mouvement (RECEPTION…), facultatif
 * @param documentId   identifiant de ce document, facultatif
 */
public record MouvementCommand(MouvementType type, long lotId, int quantite, Long sourceId, Long destinationId,
        String documentType, Long documentId) {
}
