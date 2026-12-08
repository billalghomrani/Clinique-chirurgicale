package com.clinique.pharmacie.web;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

/**
 * Renvoie l'application React (index.html) pour les routes de l'interface,
 * afin qu'un rafraîchissement sur /produits/12 fonctionne. Ne touche jamais /api.
 */
@Controller
class SpaForwardController {

    private static final String SEGMENT = "{s1:(?!api$)[^.]*}";

    @GetMapping({"/" + SEGMENT, "/" + SEGMENT + "/{s2:[^.]*}", "/" + SEGMENT + "/{s2:[^.]*}/{s3:[^.]*}"})
    String index() {
        return "forward:/index.html";
    }
}
