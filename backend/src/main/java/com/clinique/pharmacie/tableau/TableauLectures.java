package com.clinique.pharmacie.tableau;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import com.clinique.pharmacie.common.BusinessException;
import com.clinique.pharmacie.config.ClockConfig;
import com.clinique.pharmacie.tableau.TableauDtos.ConsommationPharmacie;
import com.clinique.pharmacie.tableau.TableauDtos.DemandeEnCours;
import com.clinique.pharmacie.tableau.TableauDtos.Granularite;
import com.clinique.pharmacie.tableau.TableauDtos.Indicateurs;
import com.clinique.pharmacie.tableau.TableauDtos.NonServi;
import com.clinique.pharmacie.tableau.TableauDtos.Peremption;
import com.clinique.pharmacie.tableau.TableauDtos.PointEvolution;
import com.clinique.pharmacie.tableau.TableauDtos.Rupture;
import com.clinique.pharmacie.tableau.TableauDtos.TableauResponse;
import com.clinique.pharmacie.tableau.TableauDtos.TopProduit;
import com.clinique.pharmacie.tableau.TableauDtos.ValeurPharmacie;
import com.clinique.pharmacie.utilisateur.AppUserDetails;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Tableau de bord (cahier des charges §11 et §15) : valeur et état du stock de chaque pharmacie, consommation,
 * flux de la période, produits à réapprovisionner, péremptions proches et quantités demandées non servies.
 *
 * <p>La consommation est la sortie vers les patients et les services (mouvements SORTIE) ; pour la centrale seule,
 * c'est ce qu'elle envoie aux pharmacies (ENVOI). Toutes les valeurs sont au prix d'achat des lots.
 */
@Service
class TableauLectures {

    static final int PERIODE_MAX_JOURS = 366;
    private static final int LIMITE_LISTES = 15;

    /** Filtre « toutes les pharmacies » ou une seule, avec son type. */
    record Filtre(Long id, String type) {

        boolean tout() {
            return id == null;
        }

        boolean central() {
            return "CENTRAL".equals(type);
        }

        String sur(String colonne) {
            return id == null ? "" : " and " + colonne + " = " + id;
        }
    }

    private final JdbcClient jdbc;
    private final NiveauxStock niveaux;
    private final AlerteLectures alertes;
    private final ParametresAlerte parametres;
    private final Clock clock;

    TableauLectures(JdbcClient jdbc, NiveauxStock niveaux, AlerteLectures alertes, ParametresAlerte parametres,
            Clock clock) {
        this.jdbc = jdbc;
        this.niveaux = niveaux;
        this.alertes = alertes;
        this.parametres = parametres;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    TableauResponse lire(LocalDate duDemande, LocalDate auDemande, Long emplacementFiltre, AppUserDetails u) {
        LocalDate jour = LocalDate.now(clock);
        LocalDate au = auDemande == null ? jour : auDemande;
        LocalDate du = duDemande == null ? au.minusDays(29) : duDemande;
        long jours = ChronoUnit.DAYS.between(du, au) + 1;
        if (jours < 1 || jours > PERIODE_MAX_JOURS) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "PERIODE_INVALIDE",
                    "La période doit compter entre 1 et " + PERIODE_MAX_JOURS + " jours");
        }
        Long id = Perimetre.emplacement(emplacementFiltre, u);
        Filtre f = new Filtre(id, id == null ? null
                : jdbc.sql("select type from emplacement where id = ? and type in ('CENTRAL', 'SATELLITE')").param(id)
                        .query(String.class).optional()
                        .orElseThrow(() -> new BusinessException(HttpStatus.NOT_FOUND, "EMPLACEMENT_INTROUVABLE",
                                "Pharmacie introuvable")));
        ParametresAlerte.Valeurs p = parametres.lire();
        OffsetDateTime debut = NiveauxStock.debutJour(du);
        OffsetDateTime fin = NiveauxStock.debutJour(au.plusDays(1));

        List<NiveauxStock.Niveau> sousSeuil = niveaux.sousSeuil(id, p.couvertureJours());
        List<ValeurPharmacie> valeurs = valeurParPharmacie(f, jour, sousSeuil);
        Map<String, BigDecimal> horsPharmacies = f.tout() ? horsPharmacies() : Map.of();
        long[] peremption = new long[2];
        BigDecimal[] valeurPeremption = {BigDecimal.ZERO};
        List<Peremption> peremptions = peremptions(f, jour, p.peremptionJours(), peremption, valeurPeremption);
        Map<String, Long> demandes = compterDemandes(f);
        long[] sorties = sorties(f, debut, fin);
        BigDecimal valeurSortie = valeurConsommee(f, debut, fin);
        long duree = jours;
        BigDecimal valeurPrecedente = valeurConsommee(f, NiveauxStock.debutJour(du.minusDays(duree)), debut);
        List<PointEvolution> evolution = evolution(f, du, au, debut, fin);
        long[] service = service(f, debut, fin);

        BigDecimal centrale = BigDecimal.ZERO;
        BigDecimal satellites = BigDecimal.ZERO;
        BigDecimal perimee = BigDecimal.ZERO;
        BigDecimal bloquee = BigDecimal.ZERO;
        for (ValeurPharmacie v : valeurs) {
            if ("CENTRAL".equals(v.type())) {
                centrale = centrale.add(v.disponible());
            } else {
                satellites = satellites.add(v.disponible());
            }
            perimee = perimee.add(v.perimee());
            bloquee = bloquee.add(v.bloquee());
        }
        BigDecimal transit = horsPharmacies.getOrDefault("TRANSIT", BigDecimal.ZERO);
        BigDecimal quarantaine = horsPharmacies.getOrDefault("QUARANTAINE", BigDecimal.ZERO);
        long ruptures = sousSeuil.stream().filter(NiveauxStock.Niveau::rupture).count();
        BigDecimal receptions = BigDecimal.ZERO;
        BigDecimal envois = BigDecimal.ZERO;
        for (PointEvolution e : evolution) {
            receptions = receptions.add(e.receptions());
            envois = envois.add(e.envois());
        }
        Indicateurs indicateurs = new Indicateurs(arrondi(centrale.add(satellites).add(transit)), arrondi(centrale),
                arrondi(satellites), arrondi(transit), arrondi(quarantaine), arrondi(perimee), arrondi(bloquee),
                produitsEnStock(f, jour), ruptures, sousSeuil.size() - ruptures, peremption[0],
                arrondi(valeurPeremption[0]), peremption[1], demandes.getOrDefault("ENVOYEE", 0L),
                demandes.getOrDefault("VALIDEE", 0L), demandes.getOrDefault("EXPEDIEE", 0L), sorties[0], sorties[1],
                arrondi(valeurSortie), arrondi(valeurPrecedente), arrondi(receptions), arrondi(envois), service[0],
                service[1], service[0] == 0 ? null
                        : BigDecimal.valueOf(service[1]).divide(BigDecimal.valueOf(service[0]), 4, RoundingMode.HALF_UP)
                                .doubleValue());

        List<Rupture> listeRuptures = sousSeuil.stream().limit(LIMITE_LISTES)
                .map(n -> new Rupture(n.produitId(), n.produitCode(), n.produitNom(), n.uniteBase(), n.emplacementId(),
                        n.emplacement(), n.emplacementType(), n.disponible(), n.seuilMin(), n.seuilMax(),
                        n.consommation30j(), n.quantiteSuggeree()))
                .toList();
        return new TableauResponse(du, au, id, granularite(jours), indicateurs,
                alertes.lister(id, null, u).compteurs(), valeurs, consommationParPharmacie(f, debut, fin),
                topProduits(f, debut, fin), evolution, listeRuptures, peremptions, nonServis(f, debut, fin),
                demandesEnCours(f));
    }

    static Granularite granularite(long jours) {
        return jours <= 62 ? Granularite.JOUR : jours <= 190 ? Granularite.SEMAINE : Granularite.MOIS;
    }

    private List<ValeurPharmacie> valeurParPharmacie(Filtre f, LocalDate jour, List<NiveauxStock.Niveau> sousSeuil) {
        Map<Long, long[]> alertesParPharmacie = new HashMap<>();
        for (NiveauxStock.Niveau n : sousSeuil) {
            alertesParPharmacie.computeIfAbsent(n.emplacementId(), k -> new long[2])[n.rupture() ? 0 : 1]++;
        }
        return jdbc.sql("""
                        select e.id, e.nom, e.type,
                               coalesce(sum(st.quantite * l.prix_achat_unitaire) filter (where not l.bloque and l.date_peremption >= :jour), 0) as disponible,
                               coalesce(sum(st.quantite * l.prix_achat_unitaire) filter (where not l.bloque and l.date_peremption < :jour), 0) as perimee,
                               coalesce(sum(st.quantite * l.prix_achat_unitaire) filter (where l.bloque), 0) as bloquee,
                               count(l.id) as lots
                        from emplacement e
                        left join stock st on st.emplacement_id = e.id and st.quantite > 0
                        left join lot l on l.id = st.lot_id
                        where e.actif and e.type in ('CENTRAL', 'SATELLITE')""" + f.sur("e.id")
                        + " group by e.id order by e.type <> 'CENTRAL', lower(e.nom)")
                .param("jour", jour)
                .query((rs, i) -> {
                    long[] a = alertesParPharmacie.getOrDefault(rs.getLong("id"), new long[2]);
                    return new ValeurPharmacie(rs.getLong("id"), rs.getString("nom"), rs.getString("type"),
                            arrondi(rs.getBigDecimal("disponible")), arrondi(rs.getBigDecimal("perimee")),
                            arrondi(rs.getBigDecimal("bloquee")), rs.getLong("lots"), a[0], a[1]);
                })
                .list();
    }

    /** Valeur en transit et en quarantaine, qui n'appartient à aucune pharmacie. */
    private Map<String, BigDecimal> horsPharmacies() {
        Map<String, BigDecimal> m = new HashMap<>();
        jdbc.sql("""
                        select e.type, coalesce(sum(st.quantite * l.prix_achat_unitaire), 0) as valeur
                        from stock st join lot l on l.id = st.lot_id join emplacement e on e.id = st.emplacement_id
                        where st.quantite > 0 and e.type in ('TRANSIT', 'QUARANTAINE') group by e.type""")
                .query((rs, i) -> m.put(rs.getString("type"), rs.getBigDecimal("valeur"))).list();
        return m;
    }

    private long produitsEnStock(Filtre f, LocalDate jour) {
        return jdbc.sql("""
                        select count(distinct l.produit_id)
                        from stock st join lot l on l.id = st.lot_id join emplacement e on e.id = st.emplacement_id
                        where st.quantite > 0 and not l.bloque and l.date_peremption >= :jour
                          and e.type in ('CENTRAL', 'SATELLITE')""" + f.sur("e.id"))
                .param("jour", jour).query(Long.class).single();
    }

    /** Lots qui périment dans le délai d'alerte ; compte aussi les lots déjà périmés. */
    private List<Peremption> peremptions(Filtre f, LocalDate jour, int delai, long[] compteurs, BigDecimal[] valeur) {
        String base = """
                 from stock st
                join lot l on l.id = st.lot_id
                join produit p on p.id = l.produit_id
                join emplacement e on e.id = st.emplacement_id
                where st.quantite > 0 and not l.bloque and e.type in ('CENTRAL', 'SATELLITE')""" + f.sur("e.id");
        jdbc.sql("select count(*) filter (where l.date_peremption >= :jour and l.date_peremption <= :limite),"
                        + " coalesce(sum(st.quantite * l.prix_achat_unitaire) filter (where l.date_peremption >= :jour"
                        + " and l.date_peremption <= :limite), 0), count(*) filter (where l.date_peremption < :jour)"
                        + base)
                .param("jour", jour).param("limite", jour.plusDays(delai))
                .query((rs, i) -> {
                    compteurs[0] = rs.getLong(1);
                    valeur[0] = rs.getBigDecimal(2);
                    compteurs[1] = rs.getLong(3);
                    return null;
                }).list();
        return jdbc.sql("""
                        select l.id, l.numero, l.date_peremption, p.id as produit_id, p.code, p.nom, p.unite_base,
                               e.id as emplacement_id, e.nom as emplacement, st.quantite,
                               st.quantite * l.prix_achat_unitaire as valeur""" + base
                        + " and l.date_peremption >= :jour and l.date_peremption <= :limite"
                        + " order by l.date_peremption, valeur desc, l.id limit " + LIMITE_LISTES)
                .param("jour", jour).param("limite", jour.plusDays(delai))
                .query((rs, i) -> {
                    LocalDate d = rs.getObject("date_peremption", LocalDate.class);
                    return new Peremption(rs.getLong("id"), rs.getString("numero"), d,
                            (int) ChronoUnit.DAYS.between(jour, d), rs.getLong("produit_id"), rs.getString("code"),
                            rs.getString("nom"), rs.getString("unite_base"), rs.getLong("emplacement_id"),
                            rs.getString("emplacement"), rs.getLong("quantite"), arrondi(rs.getBigDecimal("valeur")));
                }).list();
    }

    private Map<String, Long> compterDemandes(Filtre f) {
        Map<String, Long> m = new HashMap<>();
        jdbc.sql("select statut, count(*) as n from demande where statut in ('ENVOYEE', 'VALIDEE', 'EXPEDIEE')"
                        + f.sur("emplacement_id") + " group by statut")
                .query((rs, i) -> m.put(rs.getString("statut"), rs.getLong("n"))).list();
        return m;
    }

    /** Nombre de sorties (bons) et quantité sortie pendant la période. */
    private long[] sorties(Filtre f, OffsetDateTime debut, OffsetDateTime fin) {
        return jdbc.sql("""
                        select count(distinct m.document_id), coalesce(sum(m.quantite), 0)
                        from mouvement m
                        where m.type = 'SORTIE' and m.date_mouvement >= :debut and m.date_mouvement < :fin"""
                        + f.sur("m.source_id"))
                .param("debut", debut).param("fin", fin)
                .query((rs, i) -> new long[] {rs.getLong(1), rs.getLong(2)}).single();
    }

    /** Condition SQL de la consommation du filtre, sur le mouvement {@code m}. */
    private static String consommation(Filtre f) {
        if (f.tout()) {
            return "m.type = 'SORTIE'";
        }
        return f.central() ? "m.type = 'ENVOI' and m.source_id = " + f.id()
                : "m.type = 'SORTIE' and m.source_id = " + f.id();
    }

    private BigDecimal valeurConsommee(Filtre f, OffsetDateTime debut, OffsetDateTime fin) {
        return jdbc.sql("select coalesce(sum(m.quantite * l.prix_achat_unitaire), 0) from mouvement m"
                        + " join lot l on l.id = m.lot_id where " + consommation(f)
                        + " and m.date_mouvement >= :debut and m.date_mouvement < :fin")
                .param("debut", debut).param("fin", fin).query(BigDecimal.class).single();
    }

    private List<ConsommationPharmacie> consommationParPharmacie(Filtre f, OffsetDateTime debut, OffsetDateTime fin) {
        return jdbc.sql("""
                        select e.id, e.nom, count(distinct m.document_id) as sorties, sum(m.quantite) as quantite,
                               sum(m.quantite * l.prix_achat_unitaire) as valeur
                        from mouvement m
                        join lot l on l.id = m.lot_id
                        join emplacement e on e.id = m.source_id
                        where m.type = 'SORTIE' and m.date_mouvement >= :debut and m.date_mouvement < :fin"""
                        + f.sur("m.source_id") + " group by e.id order by valeur desc, lower(e.nom)")
                .param("debut", debut).param("fin", fin)
                .query((rs, i) -> new ConsommationPharmacie(rs.getLong("id"), rs.getString("nom"),
                        rs.getLong("sorties"), rs.getLong("quantite"), arrondi(rs.getBigDecimal("valeur"))))
                .list();
    }

    private List<TopProduit> topProduits(Filtre f, OffsetDateTime debut, OffsetDateTime fin) {
        return jdbc.sql("""
                        select p.id, p.code, p.nom, p.unite_base, sum(m.quantite) as quantite,
                               sum(m.quantite * l.prix_achat_unitaire) as valeur
                        from mouvement m
                        join lot l on l.id = m.lot_id
                        join produit p on p.id = l.produit_id
                        where m.date_mouvement >= :debut and m.date_mouvement < :fin""" + " and " + consommation(f)
                        + " group by p.id order by valeur desc, quantite desc, lower(p.nom) limit 10")
                .param("debut", debut).param("fin", fin)
                .query((rs, i) -> new TopProduit(rs.getLong("id"), rs.getString("code"), rs.getString("nom"),
                        rs.getString("unite_base"), rs.getLong("quantite"), arrondi(rs.getBigDecimal("valeur"))))
                .list();
    }

    /**
     * Flux de la période, par jour, semaine ou mois. Pour une pharmacie satellite, « envois » est ce qu'elle a reçu
     * de la centrale ; les réceptions fournisseurs ne concernent que la centrale.
     */
    private List<PointEvolution> evolution(Filtre f, LocalDate du, LocalDate au, OffsetDateTime debut,
            OffsetDateTime fin) {
        String types;
        if (f.tout()) {
            types = "(m.type in ('SORTIE', 'RECEPTION', 'ENVOI'))";
        } else if (f.central()) {
            types = "(m.type = 'SORTIE' and m.source_id = " + f.id() + " or m.type = 'RECEPTION' or m.type = 'ENVOI')";
        } else {
            types = "(m.type = 'SORTIE' and m.source_id = " + f.id() + " or m.type = 'RECEPTION_ENVOI' and m.destination_id = "
                    + f.id() + ")";
        }
        Granularite g = granularite(ChronoUnit.DAYS.between(du, au) + 1);
        Map<LocalDate, BigDecimal[]> points = new LinkedHashMap<>();
        for (LocalDate d = debutDe(du, g); !d.isAfter(au); d = suivant(d, g)) {
            points.put(d, new BigDecimal[] {BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO});
        }
        jdbc.sql("""
                        select (m.date_mouvement at time zone :zone)::date as jour, m.type,
                               sum(m.quantite * l.prix_achat_unitaire) as valeur
                        from mouvement m join lot l on l.id = m.lot_id
                        where m.date_mouvement >= :debut and m.date_mouvement < :fin""" + " and " + types + " group by 1, 2")
                .param("zone", ClockConfig.ZONE.getId()).param("debut", debut).param("fin", fin)
                .query((rs, i) -> {
                    LocalDate cle = debutDe(rs.getObject("jour", LocalDate.class), g);
                    BigDecimal[] v = points.get(cle);
                    if (v != null) {
                        int index = switch (rs.getString("type")) {
                            case "SORTIE" -> 0;
                            case "RECEPTION" -> 1;
                            default -> 2;
                        };
                        v[index] = v[index].add(rs.getBigDecimal("valeur"));
                    }
                    return null;
                }).list();
        List<PointEvolution> liste = new ArrayList<>();
        points.forEach((d, v) -> liste.add(new PointEvolution(d, arrondi(v[0]), arrondi(v[1]), arrondi(v[2]))));
        return liste;
    }

    private static LocalDate debutDe(LocalDate d, Granularite g) {
        return switch (g) {
            case JOUR -> d;
            case SEMAINE -> d.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
            case MOIS -> d.withDayOfMonth(1);
        };
    }

    private static LocalDate suivant(LocalDate d, Granularite g) {
        return switch (g) {
            case JOUR -> d.plusDays(1);
            case SEMAINE -> d.plusWeeks(1);
            case MOIS -> d.plusMonths(1);
        };
    }

    private static final String DEMANDES_TRAITEES = """
             from ligne_demande ld
            join demande d on d.id = ld.demande_id
            where d.statut in ('VALIDEE', 'EXPEDIEE', 'RECUE', 'RECUE_ECART', 'CLOTUREE', 'REFUSEE')
              and coalesce(d.validee_le, d.envoyee_le) >= :debut and coalesce(d.validee_le, d.envoyee_le) < :fin""";

    /** Quantités demandées et accordées sur les demandes traitées pendant la période. */
    private long[] service(Filtre f, OffsetDateTime debut, OffsetDateTime fin) {
        return jdbc.sql("select coalesce(sum(ld.quantite_demandee), 0), coalesce(sum(coalesce(ld.quantite_accordee, 0)), 0)"
                        + DEMANDES_TRAITEES + f.sur("d.emplacement_id"))
                .param("debut", debut).param("fin", fin)
                .query((rs, i) -> new long[] {rs.getLong(1), rs.getLong(2)}).single();
    }

    private List<NonServi> nonServis(Filtre f, OffsetDateTime debut, OffsetDateTime fin) {
        return jdbc.sql("""
                        select p.id, p.code, p.nom, p.unite_base, count(distinct d.id) as demandes,
                               sum(ld.quantite_demandee) as demandee, sum(coalesce(ld.quantite_accordee, 0)) as accordee,
                               mode() within group (order by coalesce(ld.motif, case when d.statut = 'REFUSEE' then 'REFUS' end)) as motif"""
                        + DEMANDES_TRAITEES.replace(" from ligne_demande ld", " from ligne_demande ld join produit p on p.id = ld.produit_id")
                        + f.sur("d.emplacement_id")
                        + " group by p.id having sum(ld.quantite_demandee) > sum(coalesce(ld.quantite_accordee, 0))"
                        + " order by sum(ld.quantite_demandee) - sum(coalesce(ld.quantite_accordee, 0)) desc, lower(p.nom)"
                        + " limit " + LIMITE_LISTES)
                .param("debut", debut).param("fin", fin)
                .query((rs, i) -> new NonServi(rs.getLong("id"), rs.getString("code"), rs.getString("nom"),
                        rs.getString("unite_base"), rs.getLong("demandes"), rs.getLong("demandee"),
                        rs.getLong("accordee"), rs.getLong("demandee") - rs.getLong("accordee"), rs.getString("motif")))
                .list();
    }

    private List<DemandeEnCours> demandesEnCours(Filtre f) {
        return jdbc.sql("""
                        select d.id, d.numero, e.id as emplacement_id, e.nom as emplacement, d.statut, d.urgent,
                               case d.statut when 'ENVOYEE' then d.envoyee_le when 'VALIDEE' then d.validee_le
                                             when 'EXPEDIEE' then d.expediee_le else d.recue_le end as date,
                               (select count(*) from ligne_demande ld where ld.demande_id = d.id) as lignes
                        from demande d join emplacement e on e.id = d.emplacement_id
                        where d.statut in ('ENVOYEE', 'VALIDEE', 'EXPEDIEE', 'RECUE_ECART')""" + f.sur("d.emplacement_id")
                        + " order by d.urgent desc, date, d.id limit " + LIMITE_LISTES)
                .query((rs, i) -> {
                    OffsetDateTime d = rs.getObject("date", OffsetDateTime.class);
                    return new DemandeEnCours(rs.getLong("id"), rs.getString("numero"), rs.getLong("emplacement_id"),
                            rs.getString("emplacement"), rs.getString("statut"), rs.getBoolean("urgent"),
                            d == null ? null : d.atZoneSameInstant(ClockConfig.ZONE).toOffsetDateTime(),
                            rs.getLong("lignes"));
                }).list();
    }

    private static BigDecimal arrondi(BigDecimal v) {
        return (v == null ? BigDecimal.ZERO : v).setScale(2, RoundingMode.HALF_UP);
    }
}
