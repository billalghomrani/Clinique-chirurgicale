package com.clinique.pharmacie.fournisseur;

import com.clinique.pharmacie.fournisseur.TarifService.TarifRequest;
import com.clinique.pharmacie.fournisseur.TarifService.TarifResponse;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/fournisseurs/{fournisseurId}/tarifs")
class TarifController {

    private final TarifService service;

    TarifController(TarifService service) {
        this.service = service;
    }

    @GetMapping
    List<TarifResponse> lister(@PathVariable long fournisseurId) {
        return service.lister(fournisseurId);
    }

    @PutMapping("/{produitId}")
    @PreAuthorize("hasRole('PHARMACIEN')")
    TarifResponse enregistrer(@PathVariable long fournisseurId, @PathVariable long produitId,
            @Valid @RequestBody TarifRequest req) {
        return service.enregistrer(fournisseurId, produitId, req.prixBoite());
    }

    @DeleteMapping("/{produitId}")
    @PreAuthorize("hasRole('PHARMACIEN')")
    ResponseEntity<Void> supprimer(@PathVariable long fournisseurId, @PathVariable long produitId) {
        service.supprimer(fournisseurId, produitId);
        return ResponseEntity.noContent().build();
    }
}
