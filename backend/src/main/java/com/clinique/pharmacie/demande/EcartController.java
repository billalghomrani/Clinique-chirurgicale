package com.clinique.pharmacie.demande;

import java.util.List;

import com.clinique.pharmacie.auth.CurrentUser;
import com.clinique.pharmacie.demande.DemandeDtos.EcartResponse;
import com.clinique.pharmacie.demande.DemandeDtos.EcartTraiteResponse;
import com.clinique.pharmacie.demande.DemandeDtos.EnvoiEnTransitResponse;
import com.clinique.pharmacie.demande.DemandeDtos.TraiterEcartRequest;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/**
 * Écarts de réception et envois non réceptionnés : écrans de la pharmacie centrale (hors de /api/demandes,
 * donc fermés aux pharmacies satellites par la configuration de sécurité). Traitement réservé au pharmacien.
 */
@RestController
class EcartController {

    private final DemandeLectures lectures;
    private final ExpeditionService expedition;

    EcartController(DemandeLectures lectures, ExpeditionService expedition) {
        this.lectures = lectures;
        this.expedition = expedition;
    }

    @GetMapping("/api/ecarts")
    List<EcartResponse> ecarts() {
        return lectures.ecarts();
    }

    @PostMapping("/api/ecarts/{ligneEnvoiId}/traiter")
    @PreAuthorize("hasRole('PHARMACIEN')")
    EcartTraiteResponse traiter(@PathVariable long ligneEnvoiId, @Valid @RequestBody TraiterEcartRequest req) {
        return expedition.traiterEcart(ligneEnvoiId, req, CurrentUser.details());
    }

    @GetMapping("/api/envois-en-transit")
    List<EnvoiEnTransitResponse> envoisEnTransit() {
        return lectures.envoisEnTransit();
    }
}
