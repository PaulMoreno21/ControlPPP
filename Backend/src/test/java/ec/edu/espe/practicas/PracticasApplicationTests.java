package ec.edu.espe.practicas;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import ec.edu.espe.practicas.service.AttendanceAutoCloseScheduler;

@SpringBootTest(properties = "app.holidays.sync.enabled=false")
@EnabledIfEnvironmentVariable(named = "RUN_ORACLE_CONTEXT_TESTS", matches = "true")
class PracticasApplicationTests {

    // El test de arranque no debe cerrar jornadas existentes ni llamar al proveedor.
    @MockitoBean AttendanceAutoCloseScheduler automaticClosures;

	@Test
	void contextLoads() {
	}

}
