package com.clinique.pharmacie.audit;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;

import com.clinique.pharmacie.auth.CurrentUser;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Journal d'audit (cahier des charges §12) : chaque décision ou modification importante y laisse une ligne,
 * dans la même transaction que l'opération (une opération annulée ne laisse donc pas de trace trompeuse).
 */
@Service
public class AuditService {

    /** Longueur maximale du texte libre d'une ligne du journal. */
    static final int DETAILS_MAX = 2000;

    private final JdbcClient jdbc;
    private final Clock clock;

    AuditService(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /**
     * @param action    ce qui a été fait, en MAJUSCULES_SNAKE (VALIDATION_DEMANDE…)
     * @param entite    le type d'objet concerné (DEMANDE, SORTIE…)
     * @param entiteId  son identifiant, facultatif
     * @param reference son numéro lisible (DEM-2026-00001…), facultatif
     * @param details   ce qui a changé, en clair, facultatif
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void journaliser(long utilisateurId, String action, String entite, Long entiteId, String reference,
            String details) {
        String texte = details == null || details.isBlank() ? null : details.strip();
        if (texte != null && texte.length() > DETAILS_MAX) {
            texte = texte.substring(0, DETAILS_MAX - 1) + "…";
        }
        jdbc.sql("""
                        insert into journal_audit (date_action, utilisateur_id, action, entite, entite_id, reference, details)
                        values (:date, :utilisateur, :action, :entite, :entiteId, :reference, :details)""")
                .param("date", Timestamp.from(Instant.now(clock)))
                .param("utilisateur", utilisateurId)
                .param("action", action)
                .param("entite", entite)
                .param("entiteId", entiteId)
                .param("reference", reference)
                .param("details", texte)
                .update();
    }

    /**
     * Comme {@link #journaliser}, pour l'utilisateur connecté. Une opération lancée sans utilisateur connecté
     * (création du premier administrateur au démarrage…) ne laisse pas de ligne : personne n'en est l'auteur.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void journaliserUtilisateurCourant(String action, String entite, Long entiteId, String reference,
            String details) {
        long utilisateur;
        try {
            utilisateur = CurrentUser.id();
        } catch (IllegalStateException sansUtilisateur) {
            return;
        }
        journaliser(utilisateur, action, entite, entiteId, reference, details);
    }
}
