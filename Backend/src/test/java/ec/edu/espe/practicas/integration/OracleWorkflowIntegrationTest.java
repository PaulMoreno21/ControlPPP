package ec.edu.espe.practicas.integration;

import static org.junit.jupiter.api.Assertions.*;

import ec.edu.espe.practicas.dto.*;
import ec.edu.espe.practicas.model.*;
import ec.edu.espe.practicas.repository.*;
import ec.edu.espe.practicas.service.*;
import ec.edu.espe.practicas.service.exception.BusinessRuleViolationException;
import jakarta.persistence.EntityManager;
import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.apache.poi.xwpf.extractor.XWPFWordExtractor;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.transaction.AfterTransaction;
import org.springframework.transaction.annotation.Transactional;

/** Oracle real, fixtures ficticios por caso y rollback. Nunca usa cuentas existentes. */
@SpringBootTest(properties = "app.holidays.sync.enabled=false")
@EnabledIfEnvironmentVariable(named = "RUN_ORACLE_WORKFLOW_TESTS", matches = "true")
@Import(OracleWorkflowIntegrationTest.ClockConfiguration.class)
@Transactional
class OracleWorkflowIntegrationTest {
    @MockitoBean AttendanceAutoCloseScheduler automaticClosures;
    @Autowired UserRepository users;
    @Autowired RoleRepository roles;
    @Autowired UserRoleRepository userRoles;
    @Autowired LaboratoryRepository laboratories;
    @Autowired HolidayRepository holidays;
    @Autowired AttendanceRepository attendances;
    @Autowired AssignmentRepository assignmentRows;
    @Autowired ActivityRepository activityRows;
    @Autowired ActivityService activities;
    @Autowired AssignmentAdministrationService assignments;
    @Autowired UserAdministrationService administration;
    @Autowired AttendanceService attendance;
    @Autowired ActivityReportService reports;
    @Autowired List<BitacoraExporter> exporters;
    @Autowired EntityManager entityManager;
    @Autowired JdbcTemplate jdbc;
    @Autowired ControlledClock clock;
    private String marker;
    private User administrator, trainee, tutor;
    private Laboratory laboratory;
    private LocalDate day;

    @BeforeEach void fixtures() {
        marker = "it" + UUID.randomUUID().toString().replace("-", "");
        day = availableWorkday(LocalDate.now(ZoneId.of("America/Guayaquil")).minusDays(45));
        clock.set(day.atTime(9, 0));
        laboratory = laboratories.saveAndFlush(Laboratory.create(marker, "Integración transaccional"));
        administrator = user("a", RoleName.ADMIN_GENERAL, null);
        trainee = user("p", RoleName.PRACTICANTE, laboratory);
        tutor = user("t", RoleName.TUTOR_ESPE, laboratory);
        entityManager.flush();
    }

    private User user(String suffix, RoleName role, Laboratory scope) {
        String id = UUID.randomUUID().toString().replace("-", "").substring(0, 10);
        User user = users.saveAndFlush(User.create(id, "Prueba", "Integración", marker + suffix + "@example.invalid",
                "hash-ficticio-sin-acceso", AccountType.LOCAL));
        userRoles.saveAndFlush(UserRole.assign(user, roles.findByName(role).orElseThrow(), scope));
        return user;
    }

    private Authentication auth(User user) {
        return new JwtAuthenticationToken(Jwt.withTokenValue("solo-prueba-interna")
                .header("alg", "HS256").subject(user.getEmail()).claim("email", user.getEmail()).build());
    }

    private LocalDate availableWorkday(LocalDate start) {
        LocalDate value = start;
        while (value.getDayOfWeek().getValue() > 5 || holidays.findByDate(value).isPresent()) value = value.plusDays(1);
        return value;
    }

    private Activity draft(String description, LocalDate date, String hours) {
        return activities.createDraft(trainee.getId(), date, description, new BigDecimal(hours));
    }

    private void assign() {
        assignments.assignTutor(auth(administrator), laboratory.getId(), new AssignmentRequest(trainee.getId(), tutor.getId()));
    }

    @AfterTransaction void verifiesRollback() {
        if (marker != null) {
            assertEquals(0L, jdbc.queryForObject("select count(*) from TCWUSUARIOS where TCWUSUARIOS_CORREO like ?",
                    Long.class, marker + "%@example.invalid"));
            assertEquals(0L, jdbc.queryForObject("select count(*) from TCWLABORATORIOS where TCWLABORATORIOS_NOMBRE=?",
                    Long.class, marker));
        }
    }

    @Test void rechazoCorregidoConservaObservacionYTerminaAceptadoEnOracle() {
        assign();
        Activity activity = draft("Informe inicial", day, "2");
        var first = activities.submit(trainee.getId(), activity.getId());
        activities.review(tutor.getId(), first.getId(), ReviewDecision.RECHAZADA, "Incluye los resultados.");
        entityManager.flush(); entityManager.clear();
        var rejected = activities.listResponsesForTrainee(trainee.getId(), day, day).getFirst();
        assertEquals("Incluye los resultados.", rejected.observation());
        activities.updateDraft(trainee.getId(), activity.getId(), day, "Informe corregido", new BigDecimal("2"));
        var second = activities.submit(trainee.getId(), activity.getId());
        assertEquals(2, second.getSubmissionNumber());
        activities.review(tutor.getId(), second.getId(), ReviewDecision.ACEPTADA, null);
        entityManager.flush(); entityManager.clear();
        assertEquals(ActivityStatus.ACEPTADA, activityRows.findById(activity.getId()).orElseThrow().getStatus());
        assertEquals(0, activities.listPendingForTutor(tutor.getId()).size());
        assertEquals(2L, jdbc.queryForObject("select count(*) from TCWENVIOACTIVIDADES where TCWACTIVIDADES_ID=?", Long.class, activity.getId()));
    }

    @Test void reasignacionMantieneUnTutorVigenteYDesvinculaSinBorrarHistorial() {
        assign();
        User replacement = user("r", RoleName.TUTOR_ESPE, laboratory);
        var assignment = assignments.assignTutor(auth(administrator), laboratory.getId(), new AssignmentRequest(trainee.getId(), replacement.getId()));
        entityManager.flush(); entityManager.clear();
        assertEquals(replacement.getId(), assignmentRows.findByTraineeIdAndCurrent(trainee.getId(), 1).orElseThrow().getTutor().getId());
        assignments.unlinkTutor(auth(administrator), laboratory.getId(), assignment.id());
        entityManager.flush(); entityManager.clear();
        assertTrue(assignmentRows.findByTraineeIdAndCurrent(trainee.getId(), 1).isEmpty());
        assertEquals(2L, jdbc.queryForObject("select count(*) from TCWASIGNACIONES where TCWUSUARIOS_ID_PRACTICANTE=?", Long.class, trainee.getId()));
    }

    @Test void edicionDeUsuarioMultirrolYDesactivacionPersistenEnOracle() {
        var result = administration.updateUser(auth(administrator), laboratory.getId(), tutor.getId(),
                new UpdateManagedUserRequest(tutor.getNationalId(), "Nombre corregido", "Integración", tutor.getEmail(),
                        List.of(RoleName.TUTOR_ESPE, RoleName.ADMIN_LABORATORIO)));
        assertEquals(2, result.roles().size());
        administration.updateUserStatus(auth(administrator), laboratory.getId(), tutor.getId(), false);
        entityManager.flush(); entityManager.clear();
        User reloaded = users.findById(tutor.getId()).orElseThrow();
        assertEquals("Nombre corregido", reloaded.getFirstName());
        assertEquals(0, reloaded.getActive());
    }

    @Test void jornadaRecuperadaSeCierraASeisHorasDentroDelMismoDia() {
        var entry = attendance.registerCheckIn(trainee.getId());
        entityManager.flush(); entityManager.clear();
        assertEquals(day.atTime(9, 0), attendance.findTodayAttendance(trainee.getId()).orElseThrow().getCheckIn());
        clock.set(day.atTime(16, 30));
        var closed = attendance.registerCheckOut(trainee.getId());
        entityManager.flush(); entityManager.clear();
        var stored = attendances.findById(entry.getId()).orElseThrow();
        assertEquals(day.atTime(15, 0), stored.getCheckOut());
        assertEquals(6, Duration.between(stored.getCheckIn(), stored.getCheckOut()).toHours());
        assertEquals(closed.getDate(), stored.getCheckOut().toLocalDate());
    }

    @Test void loteQueSuperaSeisHorasNoInsertaNingunaActividadParcial() {
        draft("Base cinco horas", day, "5");
        entityManager.flush();
        assertThrows(BusinessRuleViolationException.class, () -> activities.createDrafts(trainee.getId(), day,
                List.of(new ActivityDraftInput("Primera", new BigDecimal("0.5")), new ActivityDraftInput("Segunda", new BigDecimal("0.51")))));
        assertEquals(1L, jdbc.queryForObject("select count(*) from TCWACTIVIDADES where TCWUSUARIOS_ID_PRACTICANTE=?", Long.class, trainee.getId()));
    }

    @Test void feriadoPersistidoEnOracleImpideCrearActividadSinJornada() {
        holidays.saveAndFlush(Holiday.create(day, "Feriado temporal de prueba", administrator, LocalDateTime.now(clock)));
        assertThrows(BusinessRuleViolationException.class, () -> draft("No debe guardarse", day, "1"));
        assertTrue(activities.listForTrainee(trainee.getId(), day, day).isEmpty());
    }

    @Test void exportacionSeRestringeAlPracticantePropietario() {
        assertThrows(AccessDeniedException.class, () -> reports.getAcceptedActivities(auth(tutor), trainee.getId(), day, day));
    }

    @ParameterizedTest(name = "archivo {0} contiene solo aceptadas y horas legibles")
    @EnumSource(BitacoraFormat.class)
    void abreLosCuatroArchivosRealesConDatosDeOracle(BitacoraFormat format) throws Exception {
        clock.set(day.plusDays(40).atTime(9, 0));
        assign();
        Activity accepted = draft("ACEPTADA_INTEGRACION", day, "2");
        var acceptedSubmission = activities.submit(trainee.getId(), accepted.getId());
        activities.review(tutor.getId(), acceptedSubmission.getId(), ReviewDecision.ACEPTADA, null);
        Activity rejected = draft("RECHAZADA_NO_EXPORTAR", day, "1");
        activities.review(tutor.getId(), activities.submit(trainee.getId(), rejected.getId()).getId(), ReviewDecision.RECHAZADA, "Completar.");
        Activity pending = draft("PENDIENTE_NO_EXPORTAR", availableWorkday(day.plusDays(33)), "1");
        activities.submit(trainee.getId(), pending.getId());
        var entry = Attendance.start(trainee, day, day.atTime(9, 0)); entry.setCheckOut(day.atTime(15, 0)); attendances.saveAndFlush(entry);
        entityManager.flush(); entityManager.clear();
        var data = reports.getAcceptedActivities(auth(trainee), trainee.getId(), day, day.plusDays(40));
        assertEquals(day, activities.dateRangeForTrainee(trainee.getId()).from());
        assertEquals(1, data.activities().size());
        assertEquals(0, data.acceptedHours().compareTo(new BigDecimal("2")));
        byte[] bytes = exporters.stream().filter(exporter -> exporter.format() == format).findFirst().orElseThrow().export(data);
        String content;
        try (var input = new ByteArrayInputStream(bytes)) {
            content = switch(format) {
                case PDF -> { try(var pdf = Loader.loadPDF(bytes)) { yield new PDFTextStripper().getText(pdf); } }
                case DOCX -> { try(var doc = new XWPFDocument(input); var extractor = new XWPFWordExtractor(doc)) { yield extractor.getText(); } }
                case XLSX -> { try(var workbook = new XSSFWorkbook(input)) { StringBuilder text = new StringBuilder(); workbook.forEach(sheet -> sheet.forEach(row -> row.forEach(cell -> text.append(cell).append(' ')))); yield text.toString(); } }
                case CSV -> new String(bytes, java.nio.charset.StandardCharsets.UTF_8);
            };
        }
        assertTrue(content.contains("ACEPTADA_INTEGRACION"));
        assertFalse(content.contains("RECHAZADA_NO_EXPORTAR"));
        assertFalse(content.contains("PENDIENTE_NO_EXPORTAR"));
        assertTrue(content.contains("09:00"));
        assertTrue(content.contains("15:00"));
        assertFalse(content.contains("T09:00"));
    }

    @TestConfiguration static class ClockConfiguration {
        @Bean @Primary ControlledClock workflowClock() { return new ControlledClock(); }
    }

    static final class ControlledClock extends Clock {
        private final ZoneId zone = ZoneId.of("America/Guayaquil");
        private volatile Instant value = Instant.now();
        void set(LocalDateTime value) { this.value = value.atZone(zone).toInstant(); }
        @Override public ZoneId getZone() { return zone; }
        @Override public Clock withZone(ZoneId other) { return Clock.fixed(value, other); }
        @Override public Instant instant() { return value; }
    }
}
