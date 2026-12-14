package com.clinique.pharmacie.inventaire;

import java.net.URI;
import java.util.List;

import com.clinique.pharmacie.auth.CurrentUser;
import com.clinique.pharmacie.common.PageResponse;
import com.clinique.pharmacie.inventaire.InventaireDtos.AjoutRequest;
import com.clinique.pharmacie.inventaire.InventaireDtos.ComptageRequest;
import com.clinique.pharmacie.inventaire.InventaireDtos.CreationRequest;
import com.clinique.pharmacie.inventaire.InventaireDtos.InventaireResponse;
import com.clinique.pharmacie.inventaire.InventaireDtos.InventaireResumeResponse;
import com.clinique.pharmacie.inventaire.InventaireDtos.LigneInventaireResponse;
import com.clinique.pharmacie.inventaire.InventaireDtos.LotTrouveResponse;
import com.clinique.pharmacie.inventaire.InventaireDtos.MotifRequest;
import com.clinique.pharmacie.inventaire.InventaireLectures.Filtre;
import jakarta.validation.Valid;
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

/** Inventaires : comptés par la pharmacie concernée, validés par un pharmacien ou un administrateur. */
@RestController
@RequestMapping("/api/inventaires")
class InventaireController {

    private static final String COMPTEURS = "hasAnyRole('ADMIN', 'PHARMACIEN', 'PREPARATEUR', 'SATELLITE')";
    private static final String VALIDEURS = "hasAnyRole('ADMIN', 'PHARMACIEN')";

    private final InventaireService service;
    private final InventaireLectures lectures;

    InventaireController(InventaireService service, InventaireLectures lectures) {
        this.service = service;
        this.lectures = lectures;
    }

    @PostMapping
    @PreAuthorize(COMPTEURS)
    ResponseEntity<InventaireResponse> creer(@Valid @RequestBody CreationRequest req) {
        InventaireResponse cree = service.creer(req, CurrentUser.details());
        return ResponseEntity.created(URI.create("/api/inventaires/" + cree.id())).body(cree);
    }

    @GetMapping
    PageResponse<InventaireResumeResponse> lister(@RequestParam(required = false) Long emplacementId,
            @RequestParam(required = false) StatutInventaire statut, @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return lectures.lister(new Filtre(emplacementId, statut), page, size, CurrentUser.details());
    }

    @GetMapping("/{id}")
    InventaireResponse detail(@PathVariable long id) {
        return lectures.detail(id, CurrentUser.details());
    }

    @GetMapping("/{id}/lots")
    List<LotTrouveResponse> rechercherLots(@PathVariable long id, @RequestParam(required = false) String q) {
        return lectures.rechercherLots(id, q, CurrentUser.details());
    }

    @PutMapping("/{id}/lignes/{ligneId}")
    @PreAuthorize(COMPTEURS)
    LigneInventaireResponse compter(@PathVariable long id, @PathVariable long ligneId,
            @Valid @RequestBody ComptageRequest req) {
        return service.modifierLigne(id, ligneId, req, CurrentUser.details());
    }

    @PostMapping("/{id}/comptages")
    @PreAuthorize(COMPTEURS)
    LigneInventaireResponse ajouter(@PathVariable long id, @Valid @RequestBody AjoutRequest req) {
        return service.ajouter(id, req, CurrentUser.details());
    }

    @PostMapping("/{id}/non-comptes-a-zero")
    @PreAuthorize(COMPTEURS)
    InventaireResponse nonComptesAZero(@PathVariable long id) {
        return service.nonComptesAZero(id, CurrentUser.details());
    }

    @PostMapping("/{id}/soumission")
    @PreAuthorize(COMPTEURS)
    InventaireResponse soumettre(@PathVariable long id) {
        return service.soumettre(id, CurrentUser.details());
    }

    @PostMapping("/{id}/validation")
    @PreAuthorize(VALIDEURS)
    InventaireResponse valider(@PathVariable long id) {
        return service.valider(id, CurrentUser.details());
    }

    @PostMapping("/{id}/renvoi")
    @PreAuthorize(VALIDEURS)
    InventaireResponse renvoyer(@PathVariable long id, @Valid @RequestBody MotifRequest req) {
        return service.renvoyer(id, req.motif(), CurrentUser.details());
    }

    @PostMapping("/{id}/annulation")
    @PreAuthorize(COMPTEURS)
    InventaireResponse annuler(@PathVariable long id, @Valid @RequestBody MotifRequest req) {
        return service.annuler(id, req.motif(), CurrentUser.details());
    }
}
