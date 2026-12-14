package com.clinique.pharmacie.tableau;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

public final class AlerteDtos {

    private AlerteDtos() {
    }

    /** Les huit notifications du cahier des charges (§11). */
    public enum TypeAlerte {
        RUPTURE, STOCK_FAIBLE, PERIME, PEREMPTION_PROCHE, NOUVELLE_DEMANDE, TRANSFERT_NON_RECEPTIONNE,
        ECART_INVENTAIRE, STOCK_BLOQUE
    }

    public enum Gravite {
        CRITIQUE, ATTENTION, INFO
    }

    /**
     * Une alerte. Selon le type : produit et seuil (stock), lot et date (péremption, blocage), document lié (demande,
     * inventaire), {@code jours} = jours restants avant péremption, ou jours écoulés depuis l'expédition.
     */
    public record AlerteResponse(TypeAlerte type, Gravite gravite, Long emplacementId, String emplacement,
            Long produitId, String produitCode, String produitNom, String uniteBase, Long lotId, String lotNumero,
            LocalDate datePeremption, Long quantite, Integer seuil, Long quantiteSuggeree, Integer jours,
            String documentType, Long documentId, String reference, OffsetDateTime date) {
    }

    /** Compteurs par type (tous les types, même à zéro) et alertes filtrées. */
    public record AlertesResponse(Map<TypeAlerte, Long> compteurs, long total, long critiques,
            List<AlerteResponse> alertes) {
    }
}
