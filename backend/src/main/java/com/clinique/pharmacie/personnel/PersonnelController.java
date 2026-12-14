package com.clinique.pharmacie.personnel;

import java.net.URI;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import com.clinique.pharmacie.audit.AuditService;
import com.clinique.pharmacie.auth.CurrentUser;
import com.clinique.pharmacie.common.BusinessException;
import com.clinique.pharmacie.common.NotFoundException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Personnel de la clinique à qui les pharmacies remettent des produits (médecins, infirmiers, sages-femmes).
 * Lecture pour tout utilisateur connecté (les pharmacies satellites choisissent le demandeur dans cette liste),
 * modification par l'administrateur et le pharmacien.
 */
@RestController
@RequestMapping("/api/personnel")
class PersonnelController {

    record PersonnelRequest(@NotBlank @Size(max = 80) String nom, @Size(max = 80) String prenom,
            @NotNull CategoriePersonnel categorie, Long serviceId, @Size(max = 40) String numeroPraticien,
            Boolean actif) {
    }

    record PersonnelResponse(long id, String nom, String prenom, String nomComplet, CategoriePersonnel categorie,
            Long serviceId, String serviceNom, String numeroPraticien, boolean actif) {
    }

    private static final String SELECT = """
            select p.id, p.nom, p.prenom, p.categorie, p.service_id, s.nom as service_nom, p.numero_praticien, p.actif
            from personnel p left join service_hospitalier s on s.id = p.service_id
            """;

    private final JdbcClient jdbc;
    private final AuditService audit;

    PersonnelController(JdbcClient jdbc, AuditService audit) {
        this.jdbc = jdbc;
        this.audit = audit;
    }

    @GetMapping
    @Transactional(readOnly = true)
    List<PersonnelResponse> lister(@RequestParam(required = false) String q,
            @RequestParam(required = false) CategoriePersonnel categorie,
            @RequestParam(defaultValue = "false") boolean actifsSeulement) {
        StringBuilder where = new StringBuilder(" where true");
        Map<String, Object> params = new HashMap<>();
        if (q != null && !q.isBlank()) {
            where.append(" and (lower(p.nom) like :motif or lower(coalesce(p.prenom, '')) like :motif"
                    + " or lower(coalesce(p.prenom, '') || ' ' || p.nom) like :motif"
                    + " or lower(p.nom || ' ' || coalesce(p.prenom, '')) like :motif"
                    + " or lower(coalesce(p.numero_praticien, '')) like :motif)");
            params.put("motif", "%" + q.strip().toLowerCase(Locale.ROOT) + "%");
        }
        if (categorie != null) {
            where.append(" and p.categorie = :categorie");
            params.put("categorie", categorie.name());
        }
        if (actifsSeulement) {
            where.append(" and p.actif");
        }
        return jdbc.sql(SELECT + where + " order by lower(p.nom), lower(coalesce(p.prenom, '')), p.id")
                .params(params).query((rs, i) -> ligne(rs)).list();
    }

    @PostMapping
    @PreAuthorize("hasAnyRole('ADMIN', 'PHARMACIEN')")
    @Transactional
    ResponseEntity<PersonnelResponse> creer(@Valid @RequestBody PersonnelRequest req) {
        verifierService(req.serviceId());
        long id = jdbc.sql("""
                        insert into personnel (nom, prenom, categorie, service_id, numero_praticien, actif)
                        values (:nom, :prenom, :categorie, :service, :numero, :actif) returning id""")
                .param("nom", req.nom().strip())
                .param("prenom", texte(req.prenom()))
                .param("categorie", req.categorie().name())
                .param("service", req.serviceId())
                .param("numero", texte(req.numeroPraticien()))
                .param("actif", req.actif() == null || req.actif())
                .query(Long.class).single();
        PersonnelResponse cree = trouver(id);
        audit.journaliser(CurrentUser.id(), "CREATION_PERSONNEL", "PERSONNEL", id, cree.nomComplet(),
                cree.categorie().name());
        return ResponseEntity.created(URI.create("/api/personnel/" + id)).body(cree);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN', 'PHARMACIEN')")
    @Transactional
    PersonnelResponse modifier(@PathVariable long id, @Valid @RequestBody PersonnelRequest req) {
        PersonnelResponse avant = trouver(id);
        verifierService(req.serviceId());
        jdbc.sql("""
                        update personnel set nom = :nom, prenom = :prenom, categorie = :categorie, service_id = :service,
                               numero_praticien = :numero, actif = :actif
                        where id = :id""")
                .param("nom", req.nom().strip())
                .param("prenom", texte(req.prenom()))
                .param("categorie", req.categorie().name())
                .param("service", req.serviceId())
                .param("numero", texte(req.numeroPraticien()))
                .param("actif", req.actif() == null ? avant.actif() : req.actif())
                .param("id", id)
                .update();
        PersonnelResponse apres = trouver(id);
        audit.journaliser(CurrentUser.id(), "MODIFICATION_PERSONNEL", "PERSONNEL", id, apres.nomComplet(),
                avant.actif() != apres.actif() ? (apres.actif() ? "Réactivé" : "Désactivé") : null);
        return apres;
    }

    private PersonnelResponse trouver(long id) {
        return jdbc.sql(SELECT + " where p.id = ?").param(id).query((rs, i) -> ligne(rs)).optional()
                .orElseThrow(() -> new NotFoundException("PERSONNEL_INTROUVABLE", "Membre du personnel introuvable"));
    }

    private void verifierService(Long serviceId) {
        if (serviceId != null && jdbc.sql("select count(*) from service_hospitalier where id = ?").param(serviceId)
                .query(Long.class).single() == 0) {
            throw new BusinessException(HttpStatus.NOT_FOUND, "SERVICE_INTROUVABLE", "Service introuvable");
        }
    }

    private static String texte(String s) {
        return s == null || s.isBlank() ? null : s.strip();
    }

    private static PersonnelResponse ligne(java.sql.ResultSet rs) throws java.sql.SQLException {
        String nom = rs.getString("nom");
        String prenom = rs.getString("prenom");
        return new PersonnelResponse(rs.getLong("id"), nom, prenom, nomComplet(prenom, nom),
                CategoriePersonnel.valueOf(rs.getString("categorie")), rs.getObject("service_id", Long.class),
                rs.getString("service_nom"), rs.getString("numero_praticien"), rs.getBoolean("actif"));
    }

    /** « Prénom NOM » tel qu'affiché et recopié sur les sorties. */
    static String nomComplet(String prenom, String nom) {
        return prenom == null || prenom.isBlank() ? nom : prenom + " " + nom;
    }
}
