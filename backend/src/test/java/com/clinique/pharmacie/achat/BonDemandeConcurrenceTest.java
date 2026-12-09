package com.clinique.pharmacie.achat;

import static java.util.concurrent.TimeUnit.SECONDS;
import static org.assertj.core.api.Assertions.assertThat;

import com.clinique.pharmacie.achat.BonDemandeDtos.BonRequest;
import com.clinique.pharmacie.achat.BonDemandeDtos.LigneBonRequest;
import com.clinique.pharmacie.common.BusinessException;
import com.clinique.pharmacie.reception.ModeQuantite;
import com.clinique.pharmacie.support.Fixtures;
import com.clinique.pharmacie.support.IntegrationTest;
import java.time.LocalDate;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.function.LongConsumer;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Annuler ou clôturer pendant qu'une réception sur le même bon est en cours : l'action attend la fin de la
 * réception et décide sur le statut qu'elle laisse. Les tests tournent hors de la transaction de test (deux
 * transactions réelles) et effacent leurs données à la fin.
 */
@IntegrationTest
class BonDemandeConcurrenceTest {

    @Autowired Fixtures f;
    @Autowired BonDemandeService bons;
    @Autowired JdbcClient jdbc;
    @Autowired PlatformTransactionManager transactions;

    long produit;
    long fournisseur;
    long bon;

    private void bonEnvoye(String numero) {
        produit = f.produit("P-" + numero, "Compresse " + numero, 10, 0, "1.00");
        fournisseur = f.fournisseur("Grossiste " + numero);
        long auteur = jdbc.sql("select min(id) from app_user").query(Long.class).single();
        bon = bons.creer(new BonRequest(numero, LocalDate.of(2026, 12, 1), fournisseur, null,
                List.of(new LigneBonRequest(produit, ModeQuantite.BOITE, 3))), auteur).id();
        bons.envoyer(bon);
    }

    private void nettoyer() {
        jdbc.sql("delete from ligne_bon_demande where bon_demande_id = ?").param(bon).update();
        jdbc.sql("delete from bon_demande where id = ?").param(bon).update();
        jdbc.sql("delete from produit where id = ?").param(produit).update();
        jdbc.sql("delete from fournisseur where id = ?").param(fournisseur).update();
    }

    private String statut() {
        return jdbc.sql("select statut from bon_demande where id = ?").param(bon).query(String.class).single();
    }

    /**
     * Une réception (autre transaction) tient le bon verrouillé et lui donne {@code statutReception} ; pendant ce
     * temps {@code action} est lancée, puis la réception se termine. Renvoie le refus de l'action, ou null.
     */
    private BusinessException pendantUneReception(String statutReception, LongConsumer action) throws Exception {
        ExecutorService postes = Executors.newFixedThreadPool(2);
        CountDownLatch verrouille = new CountDownLatch(1);
        CountDownLatch terminer = new CountDownLatch(1);
        try {
            Future<?> reception = postes.submit(() -> new TransactionTemplate(transactions).executeWithoutResult(s -> {
                jdbc.sql("select id from bon_demande where id = ? for update").param(bon).query(Long.class).single();
                jdbc.sql("update bon_demande set statut = ? where id = ?").params(statutReception, bon).update();
                verrouille.countDown();
                try {
                    terminer.await(10, SECONDS);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
            }));
            assertThat(verrouille.await(10, SECONDS)).isTrue();
            Future<?> concurrente = postes.submit(() -> action.accept(bon));
            Thread.sleep(500);
            terminer.countDown();
            reception.get(10, SECONDS);
            try {
                concurrente.get(10, SECONDS);
                return null;
            } catch (ExecutionException e) {
                assertThat(e.getCause()).isInstanceOf(BusinessException.class);
                return (BusinessException) e.getCause();
            }
        } finally {
            postes.shutdownNow();
        }
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void annulerAttendLaReceptionEnCours() throws Exception {
        bonEnvoye("BC-CC1-2026");
        try {
            BusinessException refus = pendantUneReception("RECU_PARTIEL", bons::annuler);
            assertThat(refus).isNotNull();
            assertThat(refus.getCode()).isEqualTo("BON_NON_ANNULABLE");
            assertThat(statut()).isEqualTo("RECU_PARTIEL");
        } finally {
            nettoyer();
        }
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void cloturerAttendLaReceptionEnCours() throws Exception {
        bonEnvoye("BC-CC2-2026");
        jdbc.sql("update bon_demande set statut = 'RECU_PARTIEL' where id = ?").param(bon).update();
        try {
            BusinessException refus = pendantUneReception("RECU", bons::cloturer);
            assertThat(refus).isNotNull();
            assertThat(refus.getCode()).isEqualTo("BON_NON_CLOTURABLE");
            assertThat(statut()).isEqualTo("RECU");
        } finally {
            nettoyer();
        }
    }
}
