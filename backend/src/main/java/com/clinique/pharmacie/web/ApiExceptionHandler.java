package com.clinique.pharmacie.web;

import java.util.LinkedHashMap;
import java.util.Map;

import com.clinique.pharmacie.common.BusinessException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

/** Toutes les erreurs de l'API deviennent un ProblemDetail portant un {@code code}. */
@RestControllerAdvice
class ApiExceptionHandler extends ResponseEntityExceptionHandler {

    private static final Logger LOG = LoggerFactory.getLogger(ApiExceptionHandler.class);

    @ExceptionHandler(BusinessException.class)
    ProblemDetail metier(BusinessException ex) {
        return probleme(ex.getStatus(), ex.getCode(), ex.getMessage());
    }

    @ExceptionHandler(AccessDeniedException.class)
    ProblemDetail accesRefuse(AccessDeniedException ex) {
        return probleme(HttpStatus.FORBIDDEN, "ACCES_REFUSE", "Accès refusé");
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    ProblemDetail conflit(DataIntegrityViolationException ex) {
        LOG.warn("Violation d'intégrité", ex);
        return probleme(HttpStatus.CONFLICT, "CONFLIT", "Conflit avec des données existantes");
    }

    @ExceptionHandler(Exception.class)
    ProblemDetail inattendue(Exception ex) {
        LOG.error("Erreur inattendue", ex);
        return probleme(HttpStatus.INTERNAL_SERVER_ERROR, "ERREUR_INTERNE", "Erreur interne du serveur");
    }

    @Override
    protected ResponseEntity<Object> handleMethodArgumentNotValid(MethodArgumentNotValidException ex,
            HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        Map<String, String> champs = new LinkedHashMap<>();
        ex.getBindingResult().getFieldErrors()
                .forEach(e -> champs.putIfAbsent(e.getField(), e.getDefaultMessage()));
        ProblemDetail pd = probleme(HttpStatus.BAD_REQUEST, "VALIDATION", "Données invalides");
        pd.setProperty("champs", champs);
        return handleExceptionInternal(ex, pd, headers, status, request);
    }

    /** Ajoute un code aux erreurs produites par Spring (404, 405, corps illisible…). */
    @Override
    protected ResponseEntity<Object> createResponseEntity(Object body, HttpHeaders headers,
            HttpStatusCode statusCode, WebRequest request) {
        if (body instanceof ProblemDetail pd
                && (pd.getProperties() == null || !pd.getProperties().containsKey("code"))) {
            pd.setProperty("code", codePour(statusCode));
        }
        return super.createResponseEntity(body, headers, statusCode, request);
    }

    private static String codePour(HttpStatusCode status) {
        if (status.value() == 404) {
            return "INTROUVABLE";
        }
        if (status.value() == 413) {
            return "FICHIER_TROP_GRAND";
        }
        return status.is4xxClientError() ? "REQUETE_INVALIDE" : "ERREUR_INTERNE";
    }

    private static ProblemDetail probleme(HttpStatus status, String code, String detail) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(status, detail);
        pd.setTitle(status.getReasonPhrase());
        pd.setProperty("code", code);
        return pd;
    }
}
