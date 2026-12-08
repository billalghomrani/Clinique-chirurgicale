package com.clinique.pharmacie.code;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
class CodeController {

    private final CodeResolver resolver;

    CodeController(CodeResolver resolver) {
        this.resolver = resolver;
    }

    @GetMapping("/api/codes/decoder")
    DecodageResponse decoder(@RequestParam String valeur) {
        return resolver.resoudre(valeur);
    }
}
