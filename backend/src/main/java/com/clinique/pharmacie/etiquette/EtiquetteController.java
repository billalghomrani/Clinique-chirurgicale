package com.clinique.pharmacie.etiquette;

import java.util.List;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
class EtiquetteController {

    record EtiquettesRequest(@NotNull EtiquetteFormat format, @NotNull List<@NotNull EtiquetteItem> items) {
    }

    private final EtiquetteService service;

    EtiquetteController(EtiquetteService service) {
        this.service = service;
    }

    @PostMapping("/api/etiquettes/pdf")
    @PreAuthorize("hasAnyRole('PHARMACIEN', 'PREPARATEUR')")
    ResponseEntity<byte[]> pdf(@Valid @RequestBody EtiquettesRequest req) {
        byte[] pdf = service.genererPdf(req.items(), req.format());
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.inline().filename("etiquettes.pdf").build().toString())
                .body(pdf);
    }
}
