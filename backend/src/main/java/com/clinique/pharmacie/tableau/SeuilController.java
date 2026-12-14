package com.clinique.pharmacie.tableau;

import com.clinique.pharmacie.auth.CurrentUser;
import com.clinique.pharmacie.common.PageResponse;
import com.clinique.pharmacie.tableau.SeuilDtos.EtatSeuil;
import com.clinique.pharmacie.tableau.SeuilDtos.SeuilRequest;
import com.clinique.pharmacie.tableau.SeuilDtos.SeuilResponse;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/seuils")
class SeuilController {

    private static final String GESTION = "hasAnyRole('ADMIN', 'PHARMACIEN')";

    private final SeuilService service;

    SeuilController(SeuilService service) {
        this.service = service;
    }

    @GetMapping
    PageResponse<SeuilResponse> lister(@RequestParam(required = false) Long emplacementId,
            @RequestParam(required = false) String q, @RequestParam(required = false) Long categorieId,
            @RequestParam(required = false) EtatSeuil etat, @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size) {
        return service.lister(emplacementId, q, categorieId, etat, page, size, CurrentUser.details());
    }

    @PutMapping("/{emplacementId}/{produitId}")
    @PreAuthorize(GESTION)
    SeuilResponse definir(@PathVariable long emplacementId, @PathVariable long produitId,
            @Valid @RequestBody SeuilRequest req) {
        return service.definir(emplacementId, produitId, req, CurrentUser.details());
    }

    @DeleteMapping("/{emplacementId}/{produitId}")
    @PreAuthorize(GESTION)
    SeuilResponse retablir(@PathVariable long emplacementId, @PathVariable long produitId) {
        return service.retablir(emplacementId, produitId, CurrentUser.details());
    }
}
