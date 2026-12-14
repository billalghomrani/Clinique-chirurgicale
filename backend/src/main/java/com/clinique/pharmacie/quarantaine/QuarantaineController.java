package com.clinique.pharmacie.quarantaine;

import java.util.List;

import com.clinique.pharmacie.auth.CurrentUser;
import com.clinique.pharmacie.common.PageResponse;
import com.clinique.pharmacie.quarantaine.QuarantaineDtos.BlocageRequest;
import com.clinique.pharmacie.quarantaine.QuarantaineDtos.LotBloqueResponse;
import com.clinique.pharmacie.quarantaine.QuarantaineDtos.LotQuarantaineResponse;
import com.clinique.pharmacie.quarantaine.QuarantaineDtos.OperationRequest;
import com.clinique.pharmacie.quarantaine.QuarantaineDtos.OperationResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Quarantaine et lots bloqués : lecture par la centrale, décisions par le pharmacien ou l'administrateur. */
@RestController
class QuarantaineController {

    private final QuarantaineService service;
    private final QuarantaineLectures lectures;

    QuarantaineController(QuarantaineService service, QuarantaineLectures lectures) {
        this.service = service;
        this.lectures = lectures;
    }

    @GetMapping("/api/quarantaine")
    List<LotQuarantaineResponse> lots() {
        return lectures.lots();
    }

    @GetMapping("/api/quarantaine/operations")
    PageResponse<OperationResponse> operations(@RequestParam(required = false) Long lotId,
            @RequestParam(required = false) TypeOperation type, @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return lectures.operations(lotId, type, page, size);
    }

    @PostMapping("/api/quarantaine/isolements")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAnyRole('ADMIN', 'PHARMACIEN')")
    void isoler(@Valid @RequestBody OperationRequest req) {
        service.isoler(req, CurrentUser.id());
    }

    @PostMapping("/api/quarantaine/liberations")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAnyRole('ADMIN', 'PHARMACIEN')")
    void liberer(@Valid @RequestBody OperationRequest req) {
        service.liberer(req, CurrentUser.id());
    }

    @PostMapping("/api/quarantaine/destructions")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAnyRole('ADMIN', 'PHARMACIEN')")
    void detruire(@Valid @RequestBody OperationRequest req) {
        service.detruire(req, CurrentUser.id());
    }

    @GetMapping("/api/lots/bloques")
    List<LotBloqueResponse> lotsBloques() {
        return lectures.lotsBloques();
    }

    @PostMapping("/api/lots/{id}/blocage")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAnyRole('ADMIN', 'PHARMACIEN')")
    void bloquer(@PathVariable long id, @Valid @RequestBody BlocageRequest req) {
        service.bloquer(id, req, CurrentUser.id());
    }

    @PostMapping("/api/lots/{id}/deblocage")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAnyRole('ADMIN', 'PHARMACIEN')")
    void debloquer(@PathVariable long id) {
        service.debloquer(id, CurrentUser.id());
    }
}
