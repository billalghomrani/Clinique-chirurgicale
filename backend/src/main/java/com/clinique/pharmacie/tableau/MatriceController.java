package com.clinique.pharmacie.tableau;

import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import com.clinique.pharmacie.common.PageResponse;
import com.clinique.pharmacie.tableau.SeuilDtos.EtatSeuil;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Stock de toutes les pharmacies sur un seul écran (cahier des charges §11) : une ligne par produit, une colonne
 * par pharmacie. Le disponible est séparé du réservé, du périmé, du bloqué, de l'en-transit et de la quarantaine,
 * pour ne jamais présenter comme disponible ce qui ne peut pas être servi.
 */
@RestController
class MatriceController {

    record Colonne(long id, String nom, String type) {
    }

    record Cellule(long emplacementId, long disponible, long perime, long bloque, int seuilMin, EtatSeuil etat) {
    }

    /** {@code reserve} : quantités accordées sur des demandes validées, pas encore expédiées. */
    record LigneMatrice(long produitId, String code, String nom, String uniteBase, long disponibleTotal,
            long reserve, long transit, long quarantaine, List<Cellule> cellules) {
    }

    record MatriceResponse(List<Colonne> emplacements, List<LigneMatrice> lignes, long total, int page, int size) {
    }

    private final JdbcClient jdbc;
    private final Clock clock;

    MatriceController(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @GetMapping("/api/stock/matrice")
    @Transactional(readOnly = true)
    MatriceResponse matrice(@RequestParam(required = false) String q, @RequestParam(required = false) Long categorieId,
            @RequestParam(defaultValue = "false") boolean alerte, @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size) {
        LocalDate jour = LocalDate.now(clock);
        List<Colonne> colonnes = jdbc.sql("""
                        select id, nom, type from emplacement where actif and type in ('CENTRAL', 'SATELLITE')
                        order by type <> 'CENTRAL', lower(nom)""")
                .query((rs, i) -> new Colonne(rs.getLong("id"), rs.getString("nom"), rs.getString("type"))).list();
        Map<String, Object> params = new HashMap<>();
        params.put("jour", jour);
        params.put("depuis", NiveauxStock.debutJour(jour.minusDays(30)));
        StringBuilder where = new StringBuilder(" where p.actif");
        if (q != null && !q.isBlank()) {
            where.append(" and (lower(p.nom) like :motif or lower(p.code) like :motif)");
            params.put("motif", "%" + q.strip().toLowerCase(Locale.ROOT) + "%");
        }
        if (categorieId != null) {
            where.append(" and p.categorie_id = :categorie");
            params.put("categorie", categorieId);
        }
        if (alerte) {
            where.append(" and " + """
                     exists (select 1 from seuils s left join dispo d on d.produit_id = s.produit_id
                                 and d.emplacement_id = s.emplacement_id
                                 where s.produit_id = p.id and s.seuil_min > 0 and coalesce(d.disponible, 0) <= s.seuil_min)""");
        }
        String with = "with " + NiveauxStock.SEUILS;
        long total = jdbc.sql(with + " select count(*) from produit p" + where).params(params).query(Long.class)
                .single();
        Pageable pageable = PageResponse.pageable(page, size, Sort.unsorted());
        Map<Long, Object[]> produits = new LinkedHashMap<>();
        jdbc.sql(with + " select p.id, p.code, p.nom, p.unite_base from produit p" + where
                        + " order by lower(p.nom), p.id limit :limite offset :decalage")
                .params(params).param("limite", pageable.getPageSize()).param("decalage", pageable.getOffset())
                .query((rs, i) -> produits.put(rs.getLong("id"),
                        new Object[] {rs.getString("code"), rs.getString("nom"), rs.getString("unite_base")}))
                .list();
        if (produits.isEmpty()) {
            return new MatriceResponse(colonnes, List.of(), total, pageable.getPageNumber(), pageable.getPageSize());
        }
        List<Long> ids = new ArrayList<>(produits.keySet());
        Map<String, long[]> stock = new HashMap<>();
        Map<Long, long[]> horsPharmacies = new HashMap<>();
        jdbc.sql("""
                        select l.produit_id, st.emplacement_id, e.type,
                               coalesce(sum(st.quantite) filter (where not l.bloque and l.date_peremption >= :jour), 0) as disponible,
                               coalesce(sum(st.quantite) filter (where not l.bloque and l.date_peremption < :jour), 0) as perime,
                               coalesce(sum(st.quantite) filter (where l.bloque), 0) as bloque,
                               sum(st.quantite) as total
                        from stock st join lot l on l.id = st.lot_id join emplacement e on e.id = st.emplacement_id
                        where st.quantite > 0 and l.produit_id in (:ids)
                        group by l.produit_id, st.emplacement_id, e.type""")
                .param("jour", jour).param("ids", ids)
                .query((rs, i) -> {
                    long produit = rs.getLong("produit_id");
                    switch (rs.getString("type")) {
                        case "TRANSIT" -> horsPharmacies.computeIfAbsent(produit, k -> new long[2])[0] += rs.getLong("total");
                        case "QUARANTAINE" -> horsPharmacies.computeIfAbsent(produit, k -> new long[2])[1] += rs.getLong("total");
                        default -> stock.put(produit + ":" + rs.getLong("emplacement_id"),
                                new long[] {rs.getLong("disponible"), rs.getLong("perime"), rs.getLong("bloque")});
                    }
                    return null;
                }).list();
        Map<String, Integer> seuils = new HashMap<>();
        jdbc.sql(with + " select produit_id, emplacement_id, seuil_min from seuils where produit_id in (:ids)")
                .params(params).param("ids", ids)
                .query((rs, i) -> seuils.put(rs.getLong(1) + ":" + rs.getLong(2), rs.getInt(3))).list();
        Map<Long, Long> reserves = new HashMap<>();
        jdbc.sql("""
                        select ld.produit_id, sum(coalesce(ld.quantite_accordee, 0)) from ligne_demande ld
                        join demande d on d.id = ld.demande_id
                        where d.statut = 'VALIDEE' and ld.produit_id in (:ids) group by ld.produit_id""")
                .param("ids", ids).query((rs, i) -> reserves.put(rs.getLong(1), rs.getLong(2))).list();

        List<LigneMatrice> lignes = new ArrayList<>();
        produits.forEach((id, p) -> {
            List<Cellule> cellules = new ArrayList<>();
            long totalDispo = 0;
            for (Colonne c : colonnes) {
                long[] s = stock.getOrDefault(id + ":" + c.id(), new long[3]);
                int seuil = seuils.getOrDefault(id + ":" + c.id(), 0);
                EtatSeuil etat = seuil == 0 ? EtatSeuil.SANS_SEUIL
                        : s[0] == 0 ? EtatSeuil.RUPTURE : s[0] <= seuil ? EtatSeuil.FAIBLE : EtatSeuil.OK;
                cellules.add(new Cellule(c.id(), s[0], s[1], s[2], seuil, etat));
                totalDispo += s[0];
            }
            long[] h = horsPharmacies.getOrDefault(id, new long[2]);
            lignes.add(new LigneMatrice(id, (String) p[0], (String) p[1], (String) p[2], totalDispo,
                    reserves.getOrDefault(id, 0L), h[0], h[1], cellules));
        });
        return new MatriceResponse(colonnes, lignes, total, pageable.getPageNumber(), pageable.getPageSize());
    }
}
