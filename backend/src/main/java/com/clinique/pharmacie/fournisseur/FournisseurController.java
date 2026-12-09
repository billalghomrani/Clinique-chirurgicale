package com.clinique.pharmacie.fournisseur;

import java.net.URI;
import java.util.List;

import com.clinique.pharmacie.fournisseur.FournisseurService.FournisseurRequest;
import com.clinique.pharmacie.fournisseur.FournisseurService.FournisseurResponse;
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

@RestController
@RequestMapping("/api/fournisseurs")
class FournisseurController {

    private final FournisseurService service;

    FournisseurController(FournisseurService service) {
        this.service = service;
    }

    @GetMapping
    List<FournisseurResponse> rechercher(@RequestParam(required = false) String q,
            @RequestParam(required = false) Boolean actif) {
        return service.rechercher(q, actif);
    }

    @GetMapping("/{id}")
    FournisseurResponse detail(@PathVariable long id) {
        return service.detail(id);
    }

    @PostMapping
    @PreAuthorize("hasRole('PHARMACIEN')")
    ResponseEntity<FournisseurResponse> creer(@Valid @RequestBody FournisseurRequest req) {
        FournisseurResponse cree = service.creer(req);
        return ResponseEntity.created(URI.create("/api/fournisseurs/" + cree.id())).body(cree);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasRole('PHARMACIEN')")
    FournisseurResponse modifier(@PathVariable long id, @Valid @RequestBody FournisseurRequest req) {
        return service.modifier(id, req);
    }
}
