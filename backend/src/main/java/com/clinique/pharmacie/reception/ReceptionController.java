package com.clinique.pharmacie.reception;

import java.net.URI;

import com.clinique.pharmacie.auth.CurrentUser;
import com.clinique.pharmacie.common.PageResponse;
import com.clinique.pharmacie.reception.ReceptionDtos.CreerReceptionRequest;
import com.clinique.pharmacie.reception.ReceptionDtos.ReceptionResponse;
import com.clinique.pharmacie.reception.ReceptionDtos.ReceptionResumeResponse;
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

@RestController
@RequestMapping("/api/receptions")
class ReceptionController {

    private final ReceptionService service;

    ReceptionController(ReceptionService service) {
        this.service = service;
    }

    @PostMapping
    @PreAuthorize("hasAnyRole('PHARMACIEN', 'PREPARATEUR')")
    ResponseEntity<ReceptionResponse> creer(@Valid @RequestBody CreerReceptionRequest req) {
        ReceptionResponse cree = service.creer(req, CurrentUser.id());
        return ResponseEntity.created(URI.create("/api/receptions/" + cree.id())).body(cree);
    }

    @GetMapping
    PageResponse<ReceptionResumeResponse> lister(@RequestParam(required = false) Long fournisseurId,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return service.lister(fournisseurId, page, size);
    }

    @GetMapping("/{id}")
    ReceptionResponse detail(@PathVariable long id) {
        return service.detail(id);
    }
}
