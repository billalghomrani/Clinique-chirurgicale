package com.clinique.pharmacie.tableau;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

import com.clinique.pharmacie.tableau.AlerteDtos.TypeAlerte;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public final class TableauDtos {

    private TableauDtos() {
    }

    /** Blocs du tableau de bord, que chaque utilisateur affiche, masque et ordonne à son goût. */
    public enum Bloc {
        INDICATEURS, ALERTES, VALEUR_PHARMACIES, EVOLUTION, CONSOMMATION_PHARMACIES, TOP_PRODUITS, RUPTURES,
        PEREMPTIONS, NON_SERVIS, DEMANDES
    }

    public enum Granularite {
        JOUR, SEMAINE, MOIS
    }

    /**
     * Chiffres clés. Valeurs au prix d'achat des lots ; le disponible exclut les lots périmés et bloqués. Les
     * quantités demandées et accordées portent sur les demandes validées ou refusées pendant la période.
     */
    public record Indicateurs(BigDecimal valeurStock, BigDecimal valeurCentrale, BigDecimal valeurSatellites,
            BigDecimal valeurTransit, BigDecimal valeurQuarantaine, BigDecimal valeurPerimee,
            BigDecimal valeurBloquee, long produitsEnStock, long ruptures, long stocksFaibles,
            long lotsPeremptionProche, BigDecimal valeurPeremptionProche, long lotsPerimes, long demandesEnAttente,
            long demandesAPreparer, long transfertsEnCours, long sorties, long quantiteSortie,
            BigDecimal valeurSortie, BigDecimal valeurSortiePrecedente, BigDecimal valeurReceptions,
            BigDecimal valeurEnvois, long quantiteDemandee, long quantiteAccordee, Double tauxService) {
    }

    public record ValeurPharmacie(long emplacementId, String nom, String type, BigDecimal disponible,
            BigDecimal perimee, BigDecimal bloquee, long lots, long ruptures, long faibles) {
    }

    public record ConsommationPharmacie(long emplacementId, String nom, long sorties, long quantite,
            BigDecimal valeur) {
    }

    public record TopProduit(long produitId, String code, String nom, String uniteBase, long quantite,
            BigDecimal valeur) {
    }

    /** Valeurs sorties vers les patients et services, reçues des fournisseurs, envoyées aux pharmacies. */
    public record PointEvolution(LocalDate date, BigDecimal sorties, BigDecimal receptions, BigDecimal envois) {
    }

    public record Rupture(long produitId, String produitCode, String produitNom, String uniteBase,
            long emplacementId, String emplacement, String emplacementType, long disponible, int seuilMin,
            Integer seuilMax, long consommation30j, long quantiteSuggeree) {
    }

    public record Peremption(long lotId, String lotNumero, LocalDate datePeremption, int jours, long produitId,
            String produitCode, String produitNom, String uniteBase, long emplacementId, String emplacement,
            long quantite, BigDecimal valeur) {
    }

    public record NonServi(long produitId, String produitCode, String produitNom, String uniteBase, long demandes,
            long quantiteDemandee, long quantiteAccordee, long quantiteNonServie, String motifPrincipal) {
    }

    public record DemandeEnCours(long id, String numero, long emplacementId, String emplacement, String statut,
            boolean urgent, OffsetDateTime date, long lignes) {
    }

    public record TableauResponse(LocalDate du, LocalDate au, Long emplacementId, Granularite granularite,
            Indicateurs indicateurs, Map<TypeAlerte, Long> alertes, List<ValeurPharmacie> valeurParPharmacie,
            List<ConsommationPharmacie> consommationParPharmacie, List<TopProduit> topProduits,
            List<PointEvolution> evolution, List<Rupture> ruptures, List<Peremption> peremptions,
            List<NonServi> nonServis, List<DemandeEnCours> demandes) {
    }

    /** Blocs affichés dans l'ordre, et tous ceux que ce rôle peut ajouter. */
    public record DispositionResponse(List<Bloc> blocs, List<Bloc> disponibles, boolean parDefaut) {
    }

    public record DispositionRequest(@NotNull @Size(max = 20) List<@NotNull Bloc> blocs) {
    }
}
