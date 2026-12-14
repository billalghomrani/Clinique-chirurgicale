package com.clinique.pharmacie.sortie;

import java.net.URI;
import java.time.LocalDate;
import java.util.List;

import com.clinique.pharmacie.auth.CurrentUser;
import com.clinique.pharmacie.common.PageResponse;
import com.clinique.pharmacie.sortie.SortieDtos.RetourServiceRequest;
import com.clinique.pharmacie.sortie.SortieDtos.SortieRequest;
import com.clinique.pharmacie.sortie.SortieDtos.SortieResponse;
import com.clinique.pharmacie.sortie.SortieDtos.SortieResumeResponse;
import com.clinique.pharmacie.sortie.SortieDtos.TotalDemandeurResponse;
import com.clinique.pharmacie.sortie.SortieLectures.Filtre;
import com.clinique.pharmacie.sortie.SortieLectures.ServiceCourt;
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

/** Sorties : écriture par la pharmacie satellite, lecture par elle (les siennes) et par la centrale (toutes). */
@RestController
@RequestMapping("/api/sorties")
class SortieController {

    private final SortieService service;
    private final SortieLectures lectures;

    SortieController(SortieService service, SortieLectures lectures) {
        this.service = service;
        this.lectures = lectures;
    }

    @PostMapping
    @PreAuthorize("hasRole('SATELLITE')")
    ResponseEntity<SortieResponse> creer(@Valid @RequestBody SortieRequest req) {
        SortieResponse creee = service.creer(req, CurrentUser.details());
        return ResponseEntity.created(URI.create("/api/sorties/" + creee.id())).body(creee);
    }

    @PostMapping("/{id}/retours")
    @PreAuthorize("hasRole('SATELLITE')")
    SortieResponse retourner(@PathVariable long id, @Valid @RequestBody RetourServiceRequest req) {
        return service.retourner(id, req, CurrentUser.details());
    }

    @GetMapping("/{id}")
    SortieResponse detail(@PathVariable long id) {
        return lectures.detail(id, CurrentUser.details());
    }

    @GetMapping
    PageResponse<SortieResumeResponse> lister(@RequestParam(required = false) Long emplacementId,
            @RequestParam(required = false) DemandeurType demandeurType,
            @RequestParam(required = false) Long personnelId, @RequestParam(required = false) Long produitId,
            @RequestParam(required = false) LocalDate du, @RequestParam(required = false) LocalDate au,
            @RequestParam(required = false) String q, @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return lectures.lister(new Filtre(emplacementId, demandeurType, personnelId, produitId, du, au, q), page, size,
                CurrentUser.details());
    }

    /** Services actifs, pour indiquer le service bénéficiaire (la pharmacie satellite n'a pas accès à /api/services). */
    @GetMapping("/services")
    List<ServiceCourt> services() {
        return lectures.services();
    }

    @GetMapping("/totaux")
    List<TotalDemandeurResponse> totaux(@RequestParam(required = false) Long emplacementId,
            @RequestParam(required = false) DemandeurType demandeurType,
            @RequestParam(required = false) Long personnelId, @RequestParam(required = false) Long produitId,
            @RequestParam(required = false) LocalDate du, @RequestParam(required = false) LocalDate au,
            @RequestParam(required = false) String q) {
        return lectures.totaux(new Filtre(emplacementId, demandeurType, personnelId, produitId, du, au, q),
                CurrentUser.details());
    }
}
