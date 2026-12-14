package com.clinique.pharmacie.tableau;

import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import com.clinique.pharmacie.audit.AuditService;
import com.clinique.pharmacie.common.BusinessException;
import com.clinique.pharmacie.common.NotFoundException;
import com.clinique.pharmacie.common.PageResponse;
import com.clinique.pharmacie.config.ClockConfig;
import com.clinique.pharmacie.tableau.SeuilDtos.EtatSeuil;
import com.clinique.pharmacie.tableau.SeuilDtos.SeuilRequest;
import com.clinique.pharmacie.tableau.SeuilDtos.SeuilResponse;
import com.clinique.pharmacie.utilisateur.AppUserDetails;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Seuil minimal et maximal de chaque produit dans chaque pharmacie (cahier des charges §4 et §11) : le seuil du
 * sérum en réanimation peut différer de celui de l'hospitalisation.
 */
@Service
class SeuilService {

    private final JdbcClient jdbc;
    private final ParametresAlerte parametres;
    private final AuditService audit;
    private final Clock clock;

    SeuilService(JdbcClient jdbc, ParametresAlerte parametres, AuditService audit, Clock clock) {
        this.jdbc = jdbc;
        this.parametres = parametres;
        this.audit = audit;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    PageResponse<SeuilResponse> lister(Long emplacementFiltre, String q, Long categorieId, EtatSeuil etat, int page,
            int size, AppUserDetails u) {
        Long emplacement = Perimetre.emplacement(emplacementFiltre, u);
        if (emplacement == null) {
            emplacement = jdbc.sql("select id from emplacement where type = 'CENTRAL'").query(Long.class).single();
        }
        String type = typeEmplacement(emplacement);
        if (!"CENTRAL".equals(type) && !"SATELLITE".equals(type)) {
            throw new NotFoundException("EMPLACEMENT_INTROUVABLE", "Pharmacie introuvable");
        }
        final long emp = emplacement;
        LocalDate jour = LocalDate.now(clock);
        Map<String, Object> params = new HashMap<>();
        params.put("emplacement", emplacement);
        params.put("jour", jour);
        params.put("depuis", NiveauxStock.debutJour(jour.minusDays(30)));
        StringBuilder where = new StringBuilder(" where s.emplacement_id = :emplacement");
        if (q != null && !q.isBlank()) {
            where.append(" and (lower(p.nom) like :motif or lower(p.code) like :motif)");
            params.put("motif", "%" + q.strip().toLowerCase(Locale.ROOT) + "%");
        }
        if (categorieId != null) {
            where.append(" and p.categorie_id = :categorie");
            params.put("categorie", categorieId);
        }
        String disponible = "coalesce(d.disponible, 0)";
        if (etat != null) {
            where.append(switch (etat) {
                case RUPTURE -> " and s.seuil_min > 0 and " + disponible + " = 0";
                case FAIBLE -> " and s.seuil_min > 0 and " + disponible + " > 0 and " + disponible + " <= s.seuil_min";
                case OK -> " and s.seuil_min > 0 and " + disponible + " > s.seuil_min";
                case SANS_SEUIL -> " and s.seuil_min = 0";
            });
        }
        String from = """
                 from seuils s
                join produit p on p.id = s.produit_id
                join categorie c on c.id = p.categorie_id
                left join seuil_emplacement se on se.produit_id = s.produit_id and se.emplacement_id = s.emplacement_id
                left join dispo d on d.produit_id = s.produit_id and d.emplacement_id = s.emplacement_id
                left join conso co on co.produit_id = s.produit_id and co.emplacement_id = s.emplacement_id""";
        String with = "with " + NiveauxStock.SEUILS;
        long total = jdbc.sql(with + " select count(*)" + from + where).params(params).query(Long.class).single();
        Pageable pageable = PageResponse.pageable(page, size, Sort.unsorted());
        int couverture = parametres.lire().couvertureJours();
        List<SeuilResponse> contenu = jdbc.sql(with + """
                         select p.id, p.code, p.nom, c.nom as categorie, p.unite_base, p.unites_par_boite, p.seuil_min as seuil_produit,
                               s.seuil_min, s.seuil_max, se.produit_id is not null as personnalise,
                               coalesce(d.disponible, 0) as disponible, coalesce(co.quantite, 0) as conso""" + from + where
                        + " order by lower(p.nom), p.id limit :limite offset :decalage")
                .params(params)
                .param("limite", pageable.getPageSize())
                .param("decalage", pageable.getOffset())
                .query((rs, i) -> {
                    int min = rs.getInt("seuil_min");
                    Integer max = (Integer) rs.getObject("seuil_max");
                    long dispo = rs.getLong("disponible");
                    long conso = rs.getLong("conso");
                    EtatSeuil e = min == 0 ? EtatSeuil.SANS_SEUIL
                            : dispo == 0 ? EtatSeuil.RUPTURE : dispo <= min ? EtatSeuil.FAIBLE : EtatSeuil.OK;
                    return new SeuilResponse(rs.getLong("id"), rs.getString("code"), rs.getString("nom"),
                            rs.getString("categorie"), rs.getString("unite_base"), rs.getInt("unites_par_boite"),
                            emp, min, max,
                            rs.getBoolean("personnalise"), rs.getInt("seuil_produit"), dispo, conso,
                            min == 0 && max == null ? 0 : NiveauxStock.suggestion(dispo, min, max, conso, couverture), e);
                })
                .list();
        return new PageResponse<>(contenu, total, pageable.getPageNumber(), pageable.getPageSize());
    }

    @Transactional
    SeuilResponse definir(long emplacementId, long produitId, SeuilRequest req, AppUserDetails u) {
        if (req.seuilMax() != null && req.seuilMax() < req.seuilMin()) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "SEUIL_MAX_INVALIDE",
                    "Le seuil maximal doit être supérieur ou égal au seuil minimal");
        }
        String emplacement = nomPharmacie(emplacementId);
        String produit = nomProduit(produitId);
        jdbc.sql("""
                        insert into seuil_emplacement (produit_id, emplacement_id, seuil_min, seuil_max, modifie_par, modifie_le)
                        values (:produit, :emplacement, :min, :max, :par, :le)
                        on conflict (produit_id, emplacement_id) do update
                        set seuil_min = excluded.seuil_min, seuil_max = excluded.seuil_max,
                            modifie_par = excluded.modifie_par, modifie_le = excluded.modifie_le""")
                .param("produit", produitId).param("emplacement", emplacementId).param("min", req.seuilMin())
                .param("max", req.seuilMax()).param("par", u.id())
                .param("le", OffsetDateTime.now(clock).atZoneSameInstant(ClockConfig.ZONE).toOffsetDateTime())
                .update();
        audit.journaliser(u.id(), "MODIFICATION_SEUIL", "PRODUIT", produitId, emplacement,
                produit + " : minimum " + req.seuilMin() + ", maximum "
                        + (req.seuilMax() == null ? "non défini" : req.seuilMax()));
        return ligne(emplacementId, produitId, u);
    }

    @Transactional
    SeuilResponse retablir(long emplacementId, long produitId, AppUserDetails u) {
        String emplacement = nomPharmacie(emplacementId);
        String produit = nomProduit(produitId);
        int n = jdbc.sql("delete from seuil_emplacement where produit_id = ? and emplacement_id = ?")
                .params(produitId, emplacementId).update();
        if (n > 0) {
            audit.journaliser(u.id(), "MODIFICATION_SEUIL", "PRODUIT", produitId, emplacement,
                    produit + " : seuil propre supprimé");
        }
        return ligne(emplacementId, produitId, u);
    }

    private SeuilResponse ligne(long emplacementId, long produitId, AppUserDetails u) {
        String code = jdbc.sql("select code from produit where id = ?").param(produitId).query(String.class).single();
        return lister(emplacementId, code, null, null, 0, 50, u).content().stream()
                .filter(s -> s.produitId() == produitId).findFirst().orElseThrow();
    }

    private String typeEmplacement(long emplacementId) {
        return jdbc.sql("select type from emplacement where id = ?").param(emplacementId).query(String.class)
                .optional().orElseThrow(() -> new NotFoundException("EMPLACEMENT_INTROUVABLE", "Pharmacie introuvable"));
    }

    private String nomPharmacie(long emplacementId) {
        return jdbc.sql("select nom from emplacement where id = ? and type in ('CENTRAL', 'SATELLITE')")
                .param(emplacementId).query(String.class).optional()
                .orElseThrow(() -> new NotFoundException("EMPLACEMENT_INTROUVABLE", "Pharmacie introuvable"));
    }

    private String nomProduit(long produitId) {
        return jdbc.sql("select nom from produit where id = ?").param(produitId).query(String.class).optional()
                .orElseThrow(() -> new NotFoundException("PRODUIT_INTROUVABLE", "Produit introuvable"));
    }
}
