package ec.edu.espe.practicas.integration;

import static org.junit.jupiter.api.Assertions.*;

import ec.edu.espe.practicas.model.*;
import ec.edu.espe.practicas.repository.*;
import ec.edu.espe.practicas.service.AttendanceAutoCloseScheduler;
import jakarta.persistence.EntityManager;
import java.math.BigDecimal;
import java.net.*;
import java.net.http.*;
import java.nio.file.*;
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** HTTP real local + Oracle. Datos temporales confirmados para los VU y limpieza por IDs propios. */
@EnabledIfEnvironmentVariable(named = "RUN_ORACLE_HTTP_TESTS", matches = "true")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "server.address=127.0.0.1", "app.holidays.sync.enabled=false", "app.session.cookie-secure=false",
        "app.rate-limit.ip-requests=20000", "app.rate-limit.user-requests=500", "app.rate-limit.login-requests=1000"})
class OracleHttpLoadIntegrationTest {
    @LocalServerPort int port;
    @MockitoBean AttendanceAutoCloseScheduler automaticClosures;
    @Autowired UserRepository users;
    @Autowired UserRoleRepository userRoles;
    @Autowired RoleRepository roles;
    @Autowired LaboratoryRepository laboratories;
    @Autowired ActivityRepository activities;
    @Autowired PasswordEncoder encoder;
    @Autowired PlatformTransactionManager transactionManager;
    @Autowired EntityManager entityManager;
    @Autowired JdbcTemplate jdbc;

    @Test void k6SmokeYCargaGradualTresUsuariosConOracle() throws Exception {
        Path root = Path.of("..").toAbsolutePath().normalize();
        Path temporary = Files.createDirectories(root.resolve(".local/pruebas-http"));
        Path evidence = Files.createDirectories(root.resolve("documentacion/pruebas/evidencias"));
        Path accountsFile = Files.createTempFile(temporary, "cuentas-", ".json");
        List<Long> ids = new ArrayList<>();
        List<Long> labIds = new ArrayList<>();
        String[] firstAccount = new String[2];
        String marker = "k6" + UUID.randomUUID().toString().replace("-", "");
        TransactionTemplate tx = new TransactionTemplate(transactionManager);
        try {
            tx.executeWithoutResult(status -> {
                Laboratory lab = laboratories.saveAndFlush(Laboratory.create(marker, "Carga local temporal"));
                labIds.add(lab.getId());
                Role role = roles.findByName(RoleName.PRACTICANTE).orElseThrow();
                List<String> accounts = new ArrayList<>();
                for (int index = 0; index < 3; index++) {
                    String password = UUID.randomUUID().toString();
                    String email = marker + index + "@example.invalid";
                    User user = users.saveAndFlush(User.create(UUID.randomUUID().toString().substring(0, 10).replace('-', 'A'),
                            "Prueba", "Carga", email, encoder.encode(password), AccountType.LOCAL));
                    ids.add(user.getId());
                    userRoles.saveAndFlush(UserRole.assign(user, role, lab));
                    for (int n = 0; n < 20; n++) {
                        LocalDate date = LocalDate.now().minusDays(40 - n);
                        // Fixtures de consulta: no simulan el alta ni certifican su validación.
                        activities.save(Activity.draft(user, date, "Actividad ficticia para carga " + n, new BigDecimal("2")));
                    }
                    accounts.add("{\"email\":\"" + email + "\",\"password\":\"" + password + "\",\"role\":\"PRACTICANTE\"}");
                    if (index == 0) { firstAccount[0] = email; firstAccount[1] = password; }
                }
                try { Files.writeString(accountsFile, "[" + String.join(",", accounts) + "]"); }
                catch (java.io.IOException error) { throw new java.io.UncheckedIOException(error); }
            });
            verifiesRealHttpSession(firstAccount[0], firstAccount[1], ids.getFirst());
            runK6(root, accountsFile, temporary, evidence, "smoke", 1);
            runK6(root, accountsFile, temporary, evidence, "load", 3);
        } finally {
            try {
                tx.executeWithoutResult(status -> {
                    if (!ids.isEmpty()) {
                        entityManager.createQuery("delete from AuditLog a where a.user.id in :ids").setParameter("ids", ids).executeUpdate();
                        entityManager.createQuery("delete from Activity a where a.trainee.id in :ids").setParameter("ids", ids).executeUpdate();
                        entityManager.createQuery("delete from UserRole r where r.user.id in :ids").setParameter("ids", ids).executeUpdate();
                        entityManager.createQuery("delete from User u where u.id in :ids").setParameter("ids", ids).executeUpdate();
                    }
                    for (Long labId : labIds) laboratories.deleteById(labId);
                });
                assertEquals(0L, jdbc.queryForObject("select count(*) from TCWUSUARIOS where TCWUSUARIOS_CORREO like ?", Long.class, marker + "%@example.invalid"));
            } finally { Files.deleteIfExists(accountsFile); }
        }
    }

    private void runK6(Path root, Path accounts, Path temporary, Path evidence, String profile, int vus) throws Exception {
        List<String> command = new ArrayList<>(List.of("k6", "run", "--quiet", "--no-usage-report", "--include-system-env-vars=false",
                "--summary-export", evidence.resolve("k6-" + profile + ".json").toString(),
                "-e", "BASE_URL=http://127.0.0.1:" + port,
                "-e", "USERS_FILE=" + accounts,
                "-e", "PROFILE=" + profile,
                "-e", "MAX_VUS=" + vus,
                "-e", "FROM=" + LocalDate.now().minusDays(60),
                "-e", "TO=" + LocalDate.now(),
                "-e", "RATE_LIMITS_PREPARED=true",
                root.resolve("pruebas/k6/carga.js").toString()));
        Process process = new ProcessBuilder(command).directory(root.toFile()).redirectErrorStream(true)
                .redirectOutput(temporary.resolve("k6-" + profile + ".log").toFile()).start();
        if (!process.waitFor(6, TimeUnit.MINUTES)) {
            process.destroyForcibly().waitFor();
            fail("k6 excedió seis minutos; consultar el log local sin publicar credenciales.");
        }
        assertEquals(0, process.exitValue(), "k6 " + profile + ": revisar métricas en evidencias/k6-" + profile + ".json");
    }

    private void verifiesRealHttpSession(String email, String password, Long userId) throws Exception {
        CookieManager cookies = new CookieManager(null, CookiePolicy.ACCEPT_ALL);
        try (HttpClient client = HttpClient.newBuilder().cookieHandler(cookies).build()) {
            String base = "http://127.0.0.1:" + port + "/api/v1/auth";
            assertEquals(204, client.send(HttpRequest.newBuilder(URI.create(base + "/csrf")).GET().build(), HttpResponse.BodyHandlers.discarding()).statusCode());
            String body = "{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}";
            HttpRequest unprotected = HttpRequest.newBuilder(URI.create(base + "/login")).header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(body)).build();
            assertEquals(403, client.send(unprotected, HttpResponse.BodyHandlers.discarding()).statusCode());
            String wrong = "{\"email\":\"" + email + "\",\"password\":\"incorrecta-de-prueba\"}";
            HttpRequest badLogin = HttpRequest.newBuilder(URI.create(base + "/login")).header("Content-Type", "application/json")
                    .header("X-XSRF-TOKEN", csrf(cookies)).POST(HttpRequest.BodyPublishers.ofString(wrong)).build();
            assertEquals(401, client.send(badLogin, HttpResponse.BodyHandlers.discarding()).statusCode());
            assertEquals(1L, jdbc.queryForObject("select count(*) from TCWAUDITORIAS where TCWUSUARIOS_ID=? and TCWAUDITORIAS_ACCION='LOGIN_FALLIDO'", Long.class, userId));
            assertEquals(0L, jdbc.queryForObject("select count(*) from TCWAUDITORIAS where TCWUSUARIOS_ID=? and DBMS_LOB.INSTR(TCWAUDITORIAS_DETALLE,?)>0", Long.class, userId, password));
            HttpRequest login = HttpRequest.newBuilder(URI.create(base + "/login")).header("Content-Type", "application/json")
                    .header("X-XSRF-TOKEN", csrf(cookies)).POST(HttpRequest.BodyPublishers.ofString(body)).build();
            var response = client.send(login, HttpResponse.BodyHandlers.ofString());
            assertEquals(200, response.statusCode());
            assertFalse(response.body().contains("accessToken"));
            assertTrue(response.headers().allValues("Set-Cookie").stream().anyMatch(value -> value.startsWith("PPP_SESSION=") && value.contains("HttpOnly") && value.contains("SameSite=Strict")));
            assertEquals(200, client.send(HttpRequest.newBuilder(URI.create(base + "/session")).GET().build(), HttpResponse.BodyHandlers.discarding()).statusCode());
            HttpRequest logout = HttpRequest.newBuilder(URI.create(base + "/logout")).header("X-XSRF-TOKEN", csrf(cookies))
                    .POST(HttpRequest.BodyPublishers.noBody()).build();
            assertEquals(204, client.send(logout, HttpResponse.BodyHandlers.discarding()).statusCode());
            assertEquals(401, client.send(HttpRequest.newBuilder(URI.create(base + "/session")).GET().build(), HttpResponse.BodyHandlers.discarding()).statusCode());
        }
    }

    private String csrf(CookieManager cookies) {
        return cookies.getCookieStore().getCookies().stream().filter(cookie -> cookie.getName().equals("XSRF-TOKEN"))
                .map(HttpCookie::getValue).findFirst().orElseThrow();
    }
}
