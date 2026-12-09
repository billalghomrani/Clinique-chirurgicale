package com.clinique.pharmacie.achat;

import com.clinique.pharmacie.achat.BonDemandeDtos.BonRequest;
import com.clinique.pharmacie.achat.BonDemandeDtos.BonResponse;
import com.clinique.pharmacie.achat.BonDemandeDtos.BonResumeResponse;
import com.clinique.pharmacie.achat.BonDemandeDtos.ChoixFournisseurRequest;
import com.clinique.pharmacie.achat.SuggestionDtos.SuggestionResponse;
import com.clinique.pharmacie.auth.CurrentUser;
import com.clinique.pharmacie.common.PageResponse;
import com.clinique.pharmacie.etablissement.EtablissementService;
import jakarta.validation.Valid;
import java.net.URI;
import java.util.List;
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

/** Bons de demande : lecture pour tous, écriture réservée au pharmacien. */
@RestController
@RequestMapping("/api/bons-demande")
class BonDemandeController {

    private static final String PHARMACIEN = "hasRole('PHARMACIEN')";

    private final BonDemandeService service;
    private final SuggestionService suggestions;
    private final EtablissementService etablissement;

    BonDemandeController(BonDemandeService service, SuggestionService suggestions,
            EtablissementService etablissement) {
        this.service = service;
        this.suggestions = suggestions;
        this.etablissement = etablissement;
    }

    @PostMapping
    @PreAuthorize(PHARMACIEN)
    ResponseEntity<BonResponse> creer(@Valid @RequestBody BonRequest req) {
        BonResponse cree = service.creer(req, CurrentUser.id());
        return ResponseEntity.created(URI.create("/api/bons-demande/" + cree.id())).body(cree);
    }

    @PutMapping("/{id}")
    @PreAuthorize(PHARMACIEN)
    BonResponse modifier(@PathVariable long id, @Valid @RequestBody BonRequest req) {
        return service.modifier(id, req);
    }

    @PutMapping("/{id}/fournisseur")
    @PreAuthorize(PHARMACIEN)
    BonResponse choisirFournisseur(@PathVariable long id, @Valid @RequestBody ChoixFournisseurRequest req) {
        return service.choisirFournisseur(id, req.fournisseurId());
    }

    @PostMapping("/{id}/envoyer")
    @PreAuthorize(PHARMACIEN)
    BonResponse envoyer(@PathVariable long id) {
        return service.envoyer(id);
    }

    @PostMapping("/{id}/annuler")
    @PreAuthorize(PHARMACIEN)
    BonResponse annuler(@PathVariable long id) {
        return service.annuler(id);
    }

    @PostMapping("/{id}/cloturer")
    @PreAuthorize(PHARMACIEN)
    BonResponse cloturer(@PathVariable long id) {
        return service.cloturer(id);
    }

    @GetMapping("/{id}")
    BonResponse detail(@PathVariable long id) {
        return service.detail(id);
    }

    /** Lecture seule, quel que soit le statut du bon. */
    @GetMapping("/{id}/suggestion")
    SuggestionResponse suggestion(@PathVariable long id) {
        return suggestions.suggerer(id);
    }

    /** Un brouillon s'imprime en aperçu, avec un filigrane « non validé ». */
    @GetMapping("/{id}/pdf")
    ResponseEntity<byte[]> pdf(@PathVariable long id) {
        BonResponse bon = service.pourImpression(id);
        byte[] pdf = BonDemandePdf.generer(bon, etablissement.identite(), bon.statut() == StatutBon.BROUILLON);
        String fichier = bon.numero().replaceAll("[^A-Za-z0-9._-]", "_") + ".pdf";
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.inline().filename(fichier).build().toString())
                .body(pdf);
    }

    @GetMapping
    PageResponse<BonResumeResponse> lister(@RequestParam(required = false) List<StatutBon> statut,
            @RequestParam(required = false) Long fournisseurId, @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return service.lister(statut, fournisseurId, q, page, size);
    }
}
