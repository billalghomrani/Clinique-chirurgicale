package com.clinique.pharmacie.common;

import org.springframework.http.HttpStatus;

/**
 * Erreur métier renvoyée au client sous forme de ProblemDetail avec un {@code code}
 * stable (MAJUSCULES_SNAKE) que l'interface traduit.
 */
public class BusinessException extends RuntimeException {

    private final HttpStatus status;
    private final String code;

    public BusinessException(HttpStatus status, String code, String message) {
        super(message);
        this.status = status;
        this.code = code;
    }

    public HttpStatus getStatus() {
        return status;
    }

    public String getCode() {
        return code;
    }
}
