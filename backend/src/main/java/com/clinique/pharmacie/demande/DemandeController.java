package com.clinique.pharmacie.demande;

import java.net.URI;
import java.util.List;

import com.clinique.pharmacie.auth.CurrentUser;
import com.clinique.pharmacie.common.PageResponse;
import com.clinique.pharmacie.demande.DemandeDtos.CompteursResponse;
import com.clinique.pharmacie.demande.DemandeDtos.DemandeRequest;
import com.clinique.pharmacie.demande.DemandeDtos.DemandeResponse;
import com.clinique.pharmacie.demande.DemandeDtos.DemandeResumeResponse;
import com.clinique.pharmacie.demande.DemandeDtos.ExpedierRequest;
import com.clinique.pharmacie.demande.DemandeDtos.LotCentralResponse;
import com.clinique.pharmacie.demande.DemandeDtos.ProduitDemandableResponse;
import com.clinique.pharmacie.demande.DemandeDtos.ReceptionEnvoiRequest;
import com.clinique.pharmacie.demande.DemandeDtos.RefuserRequest;
import com.clinique.pharmacie.demande.DemandeDtos.ValiderRequest;
import com.clinique.pharmacie.etablissement.EtablissementService;
import jakarta.validation.Valid;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Demandes des pharmacies satellites. Écriture côté satellite réservée au rôle SATELLITE ; lecture pour tous,
 * chacun ne voyant que ce que {@link DemandeService} lui laisse voir.
 */
@RestController
@RequestMapping("/api/demandes")
class DemandeController {

    private static final String SATELLITE = "hasRole('SATELLITE')";
    private static final String PHARMACIEN = "hasRole('PHARMACIEN')";
    private static final String PREPARATION = "hasAnyRole('PHARMACIEN', 'PREPARATEUR')";

    private final DemandeService service;
    private final DemandeLectures lectures;
    private final ExpeditionService expedition;
    private final EtablissementService etablissement;

    DemandeController(DemandeService service, DemandeLectures lectures, ExpeditionService expedition,
            EtablissementService etablissement) {
        this.service = service;
        this.lectures = lectures;
        this.expedition = expedition;
        this.etablissement = etablissement;
    }

    @PostMapping
    @PreAuthorize(SATELLITE)
    ResponseEntity<DemandeResponse> creer(@Valid @RequestBody DemandeRequest req) {
        DemandeResponse creee = service.creer(req, CurrentUser.details());
        return ResponseEntity.created(URI.create("/api/demandes/" + creee.id())).body(creee);
    }

    @PutMapping("/{id}")
    @PreAuthorize(SATELLITE)
    DemandeResponse modifier(@PathVariable long id, @Valid @RequestBody DemandeRequest req) {
        return service.modifier(id, req, CurrentUser.details());
    }

    @PostMapping("/{id}/envoyer")
    @PreAuthorize(SATELLITE)
    DemandeResponse envoyer(@PathVariable long id) {
        return service.envoyer(id, CurrentUser.details());
    }

    @PostMapping("/{id}/annuler")
    @PreAuthorize(SATELLITE)
    DemandeResponse annuler(@PathVariable long id) {
        return service.annuler(id, CurrentUser.details());
    }

    @PostMapping("/{id}/valider")
    @PreAuthorize(PHARMACIEN)
    DemandeResponse valider(@PathVariable long id, @Valid @RequestBody ValiderRequest req) {
        return service.valider(id, req, CurrentUser.details());
    }

    @PostMapping("/{id}/refuser")
    @PreAuthorize(PHARMACIEN)
    DemandeResponse refuser(@PathVariable long id, @Valid @RequestBody RefuserRequest req) {
        return service.refuser(id, req, CurrentUser.details());
    }

    @PostMapping("/{id}/expedier")
    @PreAuthorize(PREPARATION)
    DemandeResponse expedier(@PathVariable long id, @Valid @RequestBody ExpedierRequest req) {
        return expedition.expedier(id, req, CurrentUser.details());
    }

    @PostMapping("/{id}/receptionner")
    @PreAuthorize(SATELLITE)
    DemandeResponse receptionner(@PathVariable long id, @Valid @RequestBody ReceptionEnvoiRequest req) {
        return expedition.receptionner(id, req, CurrentUser.details());
    }

    @GetMapping("/{id}/lots-centraux")
    @PreAuthorize(PREPARATION)
    List<LotCentralResponse> lotsCentraux(@PathVariable long id) {
        service.trouverVisible(id, CurrentUser.details());
        return lectures.lotsCentraux(id);
    }

    @GetMapping("/{id}/bon-transfert")
    ResponseEntity<byte[]> bonTransfert(@PathVariable long id) {
        DemandeResponse demande = service.pourBonTransfert(id, CurrentUser.details());
        byte[] pdf = BonTransfertPdf.generer(etablissement.identite(), demande);
        String fichier = "bon-transfert-" + demande.numero().replaceAll("[^A-Za-z0-9._-]", "_") + ".pdf";
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.inline().filename(fichier).build().toString())
                .body(pdf);
    }

    @GetMapping("/{id}")
    DemandeResponse detail(@PathVariable long id) {
        return service.detail(id, CurrentUser.details());
    }

    @GetMapping
    PageResponse<DemandeResumeResponse> lister(@RequestParam(defaultValue = "false") boolean aTraiter,
            @RequestParam(name = "statut", required = false) List<StatutDemande> statuts,
            @RequestParam(required = false) Long emplacementId, @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return service.lister(aTraiter, statuts, emplacementId, page, size, CurrentUser.details());
    }

    @GetMapping("/produits")
    List<ProduitDemandableResponse> produits(@RequestParam(defaultValue = "") String q) {
        return lectures.produits(q, CurrentUser.details());
    }

    /** Pharmacie satellite : produits au seuil ou en dessous, à ajouter d'un clic à une demande. */
    @GetMapping("/suggestions")
    @PreAuthorize("hasRole('SATELLITE')")
    List<ProduitDemandableResponse> suggestions() {
        return lectures.suggestions(CurrentUser.details());
    }

    @GetMapping("/compteurs")
    CompteursResponse compteurs() {
        return lectures.compteurs(CurrentUser.details());
    }
}
