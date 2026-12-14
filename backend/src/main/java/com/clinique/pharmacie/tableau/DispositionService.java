package com.clinique.pharmacie.tableau;

import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Optional;

import com.clinique.pharmacie.common.BusinessException;
import com.clinique.pharmacie.tableau.TableauDtos.Bloc;
import com.clinique.pharmacie.tableau.TableauDtos.DispositionResponse;
import com.clinique.pharmacie.utilisateur.AppUserDetails;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Blocs du tableau de bord de chaque utilisateur : il en ajoute, en retire et les réordonne ; enregistré par compte. */
@Service
class DispositionService {

    static final List<Bloc> CENTRALE = List.of(Bloc.INDICATEURS, Bloc.ALERTES, Bloc.VALEUR_PHARMACIES,
            Bloc.EVOLUTION, Bloc.CONSOMMATION_PHARMACIES, Bloc.TOP_PRODUITS, Bloc.RUPTURES, Bloc.PEREMPTIONS,
            Bloc.NON_SERVIS, Bloc.DEMANDES);
    static final List<Bloc> SATELLITE = List.of(Bloc.INDICATEURS, Bloc.ALERTES, Bloc.RUPTURES, Bloc.PEREMPTIONS,
            Bloc.EVOLUTION, Bloc.TOP_PRODUITS, Bloc.DEMANDES, Bloc.NON_SERVIS);

    private final JdbcClient jdbc;
    private final Clock clock;

    DispositionService(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    static List<Bloc> disponibles(AppUserDetails u) {
        return u.estSatellite() ? SATELLITE : CENTRALE;
    }

    @Transactional(readOnly = true)
    DispositionResponse lire(AppUserDetails u) {
        List<Bloc> permis = disponibles(u);
        Optional<String> enregistre = jdbc.sql("select blocs from disposition_tableau where utilisateur_id = ?")
                .param(u.id()).query(String.class).optional();
        if (enregistre.isEmpty()) {
            return new DispositionResponse(permis, permis, true);
        }
        List<Bloc> blocs = enregistre.get().isBlank() ? List.of()
                : Arrays.stream(enregistre.get().split(",")).filter(b -> estBloc(b)).map(Bloc::valueOf)
                        .filter(permis::contains).distinct().toList();
        return new DispositionResponse(blocs, permis, false);
    }

    @Transactional
    DispositionResponse enregistrer(List<Bloc> blocs, AppUserDetails u) {
        List<Bloc> permis = disponibles(u);
        var uniques = new LinkedHashSet<>(blocs);
        if (uniques.size() != blocs.size() || !permis.containsAll(uniques)) {
            throw new BusinessException(HttpStatus.BAD_REQUEST, "BLOC_INVALIDE", "Bloc inconnu ou en double");
        }
        String texte = String.join(",", blocs.stream().map(Bloc::name).toList());
        jdbc.sql("""
                        insert into disposition_tableau (utilisateur_id, blocs, modifie_le) values (?, ?, ?)
                        on conflict (utilisateur_id) do update set blocs = excluded.blocs, modifie_le = excluded.modifie_le""")
                .params(u.id(), texte, OffsetDateTime.now(clock)).update();
        return lire(u);
    }

    @Transactional
    DispositionResponse reinitialiser(AppUserDetails u) {
        jdbc.sql("delete from disposition_tableau where utilisateur_id = ?").param(u.id()).update();
        return lire(u);
    }

    private static boolean estBloc(String b) {
        return Arrays.stream(Bloc.values()).anyMatch(x -> x.name().equals(b));
    }
}
