package com.clinique.pharmacie.retour;

import java.net.URI;
import java.time.LocalDate;

import com.clinique.pharmacie.auth.CurrentUser;
import com.clinique.pharmacie.common.PageResponse;
import com.clinique.pharmacie.retour.RetourDtos.RetourRequest;
import com.clinique.pharmacie.retour.RetourDtos.RetourResponse;
import com.clinique.pharmacie.retour.RetourDtos.RetourResumeResponse;
import com.clinique.pharmacie.retour.RetourDtos.TraitementRequest;
import com.clinique.pharmacie.retour.RetourLectures.Filtre;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Retours vers la centrale : envoyés par la pharmacie satellite, traités par la pharmacie centrale. */
@RestController
@RequestMapping("/api/retours")
class RetourController {

    private final RetourService service;
    private final RetourLectures lectures;

    RetourController(RetourService service, RetourLectures lectures) {
        this.service = service;
        this.lectures = lectures;
    }

    @PostMapping
    @PreAuthorize("hasRole('SATELLITE')")
    ResponseEntity<RetourResponse> creer(@Valid @RequestBody RetourRequest req) {
        RetourResponse cree = service.creer(req, CurrentUser.details());
        return ResponseEntity.created(URI.create("/api/retours/" + cree.id())).body(cree);
    }

    @PostMapping("/{id}/traitement")
    @PreAuthorize("hasAnyRole('ADMIN', 'PHARMACIEN')")
    RetourResponse traiter(@PathVariable long id, @Valid @RequestBody TraitementRequest req) {
        return service.traiter(id, req, CurrentUser.details());
    }

    @GetMapping("/{id}")
    RetourResponse detail(@PathVariable long id) {
        return lectures.detail(id, CurrentUser.details());
    }

    @GetMapping
    PageResponse<RetourResumeResponse> lister(@RequestParam(required = false) Long emplacementId,
            @RequestParam(required = false) StatutRetour statut, @RequestParam(required = false) LocalDate du,
            @RequestParam(required = false) LocalDate au, @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return lectures.lister(new Filtre(emplacementId, statut, du, au, q), page, size, CurrentUser.details());
    }
}
