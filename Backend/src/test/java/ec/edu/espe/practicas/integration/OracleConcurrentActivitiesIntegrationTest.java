package ec.edu.espe.practicas.integration;

import static org.junit.jupiter.api.Assertions.*;

import ec.edu.espe.practicas.model.*;
import ec.edu.espe.practicas.repository.*;
import ec.edu.espe.practicas.service.*;
import ec.edu.espe.practicas.service.exception.BusinessRuleViolationException;
import jakarta.persistence.EntityManager;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;
import java.util.concurrent.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Transacciones distintas y confirmadas; limpieza exclusiva de fixtures por ID. */
@SpringBootTest(properties = "app.holidays.sync.enabled=false")
@EnabledIfEnvironmentVariable(named = "RUN_ORACLE_WORKFLOW_TESTS", matches = "true")
class OracleConcurrentActivitiesIntegrationTest {
    @MockitoBean AttendanceAutoCloseScheduler automaticClosures;
    @Autowired UserRepository users;
    @Autowired HolidayRepository holidays;
    @Autowired ActivityRepository rows;
    @Autowired ActivityService activities;
    @Autowired PlatformTransactionManager transactionManager;
    @Autowired EntityManager entityManager;

    @Test void dosTransaccionesSimultaneasNoSuperanSeisHoras() throws Exception {
        TransactionTemplate tx = new TransactionTemplate(transactionManager);
        String marker = "concurrencia" + UUID.randomUUID().toString().replace("-", "");
        Long[] userId = {null};
        try {
            tx.executeWithoutResult(status -> userId[0] = users.saveAndFlush(User.create(
                    UUID.randomUUID().toString().replace("-", "").substring(0, 10), "Prueba", "Concurrencia",
                    marker + "@example.invalid", "hash-sin-acceso", AccountType.LOCAL)).getId());
            // Repetir el escenario en tres fechas distintas; no comparte la transacción del test.
            for (int attempt = 0; attempt < 3; attempt++) {
                LocalDate candidate = LocalDate.now().minusDays(80 + attempt * 7);
                while (candidate.getDayOfWeek().getValue() > 5 || holidays.existsByDateAndActive(candidate, 1)) candidate = candidate.minusDays(1);
                LocalDate date = candidate;
                activities.createDraft(userId[0], date, "Base de cinco horas", new BigDecimal("5"));
                CountDownLatch ready = new CountDownLatch(2);
                CountDownLatch start = new CountDownLatch(1);
                Callable<Boolean> create = () -> {
                    ready.countDown();
                    assertTrue(start.await(10, TimeUnit.SECONDS));
                    try { activities.createDraft(userId[0], date, "Alta simultánea", BigDecimal.ONE); return true; }
                    catch (BusinessRuleViolationException expected) { return false; }
                };
                try (ExecutorService executor = Executors.newFixedThreadPool(2)) {
                    Future<Boolean> first = executor.submit(create);
                    Future<Boolean> second = executor.submit(create);
                    assertTrue(ready.await(10, TimeUnit.SECONDS)); start.countDown();
                    int accepted = (first.get(30, TimeUnit.SECONDS) ? 1 : 0) + (second.get(30, TimeUnit.SECONDS) ? 1 : 0);
                    BigDecimal total = tx.execute(status -> rows.findByTraineeIdAndDateGreaterThanEqualAndDateLessThanOrderByIdAsc(
                                    userId[0], date, date.plusDays(1)).stream().map(Activity::getDurationHours).reduce(BigDecimal.ZERO, BigDecimal::add));
                    assertEquals(0, new BigDecimal("6").compareTo(total), "Oracle debe conservar un máximo de seis horas bajo concurrencia.");
                    assertEquals(1, accepted, "Solo una de las dos altas puede completar la hora disponible.");
                }
            }
        } finally {
            if (userId[0] != null) tx.executeWithoutResult(status -> {
                entityManager.createQuery("delete from AuditLog a where a.user.id=:id").setParameter("id", userId[0]).executeUpdate();
                entityManager.createQuery("delete from Activity a where a.trainee.id=:id").setParameter("id", userId[0]).executeUpdate();
                users.deleteById(userId[0]);
            });
            assertTrue(users.findByEmailIgnoreCase(marker + "@example.invalid").isEmpty());
        }
    }
}
