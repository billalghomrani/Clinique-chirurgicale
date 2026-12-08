package com.clinique.pharmacie.structure;

import java.net.URI;
import java.util.List;

import com.clinique.pharmacie.structure.StructureDtos.EmplacementResponse;
import com.clinique.pharmacie.structure.StructureDtos.ModifierRequest;
import com.clinique.pharmacie.structure.StructureDtos.NomRequest;
import com.clinique.pharmacie.structure.StructureDtos.ServiceResponse;
import com.clinique.pharmacie.structure.StructureDtos.UniteResponse;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
class StructureController {

    private final StructureService service;

    StructureController(StructureService service) {
        this.service = service;
    }

    @GetMapping("/services")
    List<ServiceResponse> services() {
        return service.listerServices();
    }

    @PostMapping("/services")
    @PreAuthorize("hasRole('ADMIN')")
    ResponseEntity<ServiceResponse> creerService(@Valid @RequestBody NomRequest req) {
        ServiceResponse cree = service.creerService(req.nom());
        return ResponseEntity.created(URI.create("/api/services/" + cree.id())).body(cree);
    }

    @PutMapping("/services/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    ServiceResponse modifierService(@PathVariable long id, @Valid @RequestBody ModifierRequest req) {
        return service.modifierService(id, req);
    }

    @PostMapping("/services/{id}/unites")
    @PreAuthorize("hasRole('ADMIN')")
    ResponseEntity<UniteResponse> creerUnite(@PathVariable long id, @Valid @RequestBody NomRequest req) {
        UniteResponse cree = service.creerUnite(id, req.nom());
        return ResponseEntity.created(URI.create("/api/unites/" + cree.id())).body(cree);
    }

    @PutMapping("/unites/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    UniteResponse modifierUnite(@PathVariable long id, @Valid @RequestBody ModifierRequest req) {
        return service.modifierUnite(id, req);
    }

    @GetMapping("/emplacements")
    List<EmplacementResponse> emplacements() {
        return service.listerEmplacements();
    }
}
