package com.clinique.pharmacie.common;

import org.springframework.http.HttpStatus;

/** Ressource introuvable (404). */
public class NotFoundException extends BusinessException {

    public NotFoundException(String code, String message) {
        super(HttpStatus.NOT_FOUND, code, message);
    }
}
