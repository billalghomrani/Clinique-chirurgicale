package com.clinique.pharmacie.demande;

import static java.util.concurrent.TimeUnit.SECONDS;
import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import com.clinique.pharmacie.common.BusinessException;
import com.clinique.pharmacie.demande.DemandeDtos.ExpedierRequest;
import com.clinique.pharmacie.demande.DemandeDtos.LigneExpeditionRequest;
import com.clinique.pharmacie.support.Fixtures;
import com.clinique.pharmacie.support.IntegrationTest;
import com.clinique.pharmacie.utilisateur.AppUserDetails;
import com.clinique.pharmacie.utilisateur.AppUserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Deux postes confirment l'envoi de la même demande : le second attend la fin du premier, voit la demande
 * expédiée et est refusé ; le stock n'a bougé qu'une fois. Hors de la transaction de test (deux transactions
 * réelles) ; les données, créées en SQL sans mouvement, sont effacées à la fin.
 */
@IntegrationTest
class ExpeditionConcurrenceTest {

    @Autowired Fixtures f;
    @Autowired ExpeditionService expedition;
    @Autowired AppUserRepository utilisateurs;
    @Autowired JdbcClient jdbc;
    @Autowired PlatformTransactionManager transactions;

    long produit;
    long lot;
    long service;
    long unite;
    long satellite;
    long demande;
    long ligne;

    private long id(String sql, Object... params) {
        return jdbc.sql(sql).params(params).query(Long.class).single();
    }

    private void demandeValidee() {
        long auteur = id("select min(id) from app_user");
        produit = id("""
                insert into produit (code, nom, categorie_id, unite_base, unites_par_boite, prix_achat, prix_usage)
                values ('P-EXP-CC', 'Seringue concurrence', ?, 'pièce', 10, 1, 1) returning id""",
                f.categorie("Consommable"));
        lot = id("insert into lot (produit_id, numero, date_peremption, prix_achat_unitaire) values (?, 'CC1', ?, ?)"
                + " returning id", produit, LocalDate.of(2027, 6, 30), new BigDecimal("1.0000"));
        jdbc.sql("insert into stock (lot_id, emplacement_id, quantite) values (?, ?, 100)")
                .params(lot, f.central()).update();
        service = id("insert into service_hospitalier (nom) values ('Service concurrence') returning id");
        unite = id("insert into unite (service_id, nom) values (?, 'Unité concurrence') returning id", service);
        satellite = id("insert into emplacement (type, unite_id, nom) values ('SATELLITE', ?, 'Service concurrence – "
                + "Unité concurrence') returning id", unite);
        demande = id("""
                insert into demande (numero, emplacement_id, statut, cree_par, cree_le, envoyee_le, validee_par,
                                     validee_le)
                values ('DEM-CC-00001', ?, 'VALIDEE', ?, now(), now(), ?, now()) returning id""",
                satellite, auteur, auteur);
        ligne = id("""
                insert into ligne_demande (demande_id, produit_id, quantite_demandee, quantite_accordee)
                values (?, ?, 50, 50) returning id""", demande, produit);
    }

    private void nettoyer() {
        jdbc.sql("delete from ligne_envoi where demande_id = ?").param(demande).update();
        jdbc.sql("delete from ligne_demande where demande_id = ?").param(demande).update();
        jdbc.sql("delete from demande where id = ?").param(demande).update();
        jdbc.sql("delete from stock where lot_id = ?").param(lot).update();
        jdbc.sql("delete from lot where id = ?").param(lot).update();
        jdbc.sql("delete from produit where id = ?").param(produit).update();
        jdbc.sql("delete from emplacement where id = ?").param(satellite).update();
        jdbc.sql("delete from unite where id = ?").param(unite).update();
        jdbc.sql("delete from service_hospitalier where id = ?").param(service).update();
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void expeditionPendantUneAutre() throws Exception {
        demandeValidee();
        AppUserDetails preparateur = new AppUserDetails(utilisateurs.findById(id("select min(id) from app_user"))
                .orElseThrow());
        ExecutorService postes = Executors.newFixedThreadPool(2);
        CountDownLatch verrouille = new CountDownLatch(1);
        try {
            Future<?> premier = postes.submit(() -> new TransactionTemplate(transactions).executeWithoutResult(s -> {
                jdbc.sql("select id from demande where id = ? for update").param(demande).query(Long.class).single();
                jdbc.sql("update demande set statut = 'EXPEDIEE' where id = ?").param(demande).update();
                verrouille.countDown();
                try {
                    Thread.sleep(500);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
            }));
            assertThat(verrouille.await(10, SECONDS)).isTrue();
            Future<?> second = postes.submit(() -> expedition.expedier(demande,
                    new ExpedierRequest(List.of(new LigneExpeditionRequest(ligne, lot, 50))), preparateur));
            premier.get(10, SECONDS);
            BusinessException refus = null;
            try {
                second.get(10, SECONDS);
            } catch (ExecutionException e) {
                assertThat(e.getCause()).isInstanceOf(BusinessException.class);
                refus = (BusinessException) e.getCause();
            }
            assertThat(refus).isNotNull();
            assertThat(refus.getCode()).isEqualTo("DEMANDE_STATUT_INVALIDE");
            assertThat(id("select quantite from stock where lot_id = ? and emplacement_id = ?", lot, f.central()))
                    .isEqualTo(100);
            assertThat(id("select count(*) from mouvement where lot_id = ? and type = 'ENVOI'", lot)).isZero();
        } finally {
            postes.shutdownNow();
            nettoyer();
        }
    }
}
