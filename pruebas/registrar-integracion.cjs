const fs = require("node:fs");
const path = require("node:path");
const dir = path.resolve(__dirname, "../documentacion/pruebas/evidencias");
const read = (file) =>
  JSON.parse(
    fs.readFileSync(path.join(dir, file), "utf8").replace(/^\uFEFF/, ""),
  );
const back = read("backend-resultados.json");
const workflows = back.cases.filter((test) =>
  test.suite.endsWith(".OracleWorkflowIntegrationTest"),
);
const concurrency = back.cases.filter((test) =>
  test.suite.endsWith(".OracleConcurrentActivitiesIntegrationTest"),
);
const http = back.cases.filter((test) =>
  test.suite.endsWith(".OracleHttpLoadIntegrationTest"),
);
const passed = (tests) =>
  tests.length > 0 && tests.every((test) => test.state === "APROBADA");
const workflowPassed = workflows.length === 11 && passed(workflows);
const concurrentPassed = passed(concurrency);
const httpPassed = passed(http);
const cases = {};
function scenario(id, state, result, evidence) {
  cases[id] = {
    Estado: state,
    Obtenido: result,
    Evidencia: evidence,
    Caso: "Ejecución de integración 27/11/2026",
    Fuente:
      "Backend/src/test/java/ec/edu/espe/practicas/integration/",
  };
}
const workflowState = workflowPassed
  ? "PARCIAL"
  : workflows.some((test) => test.state === "FALLIDA")
    ? "FALLIDA"
    : "NO EJECUTADA";
scenario(
  "INT-001",
  workflowState,
  "Oracle: edición de nombre y roles, desactivación, reasignación y desvinculación con historial. Faltan alta e aislamiento completo por rol en navegador.",
  "evidencias/backend-resultados.json",
);
scenario(
  "INT-002",
  workflowState,
  "Oracle: entrada persistida, nueva lectura y salida limitada a entrada + 6 h el mismo día con reloj controlado. Falta reiniciar realmente el proceso con jornadas vencidas.",
  "evidencias/backend-resultados.json",
);
scenario(
  "INT-003",
  workflowPassed && concurrentPassed
    ? "APROBADA"
    : concurrentPassed
      ? "PARCIAL"
      : concurrency.some((test) => test.state === "FALLIDA")
        ? "FALLIDA"
        : "NO EJECUTADA",
  "Lote inválido sin inserciones parciales y tres carreras con dos transacciones Oracle simultáneas sobre una hora disponible. Resultado de concurrencia: " +
    (concurrentPassed ? "aprobado" : "sin aprobación"),
  "evidencias/backend-resultados.json",
);
scenario(
  "INT-004",
  workflowState,
  "Ciclo completo en servicios + Oracle: enviar, rechazar con observación, corregir, reenviar y aceptar; dos envíos históricos y cero pendientes finales. Falta recorrido entre dos navegadores reales.",
  "evidencias/backend-resultados.json",
);
scenario(
  "INT-005",
  workflowPassed ? "APROBADA" : workflowState,
  "Los cuatro archivos se generaron con datos Oracle y se abrieron con PDFBox/POI/lector CSV; solo aceptadas, horas 09:00/15:00 y rango desde primera actividad. No es una revisión visual en Office.",
  "evidencias/backend-resultados.json",
);
scenario(
  "INT-006",
  "NO EJECUTADA",
  "No se ejecutó una nueva importación con proveedor real sobre el calendario existente. Requiere entorno aislado para comprobar correcciones e importación anual sin afectar feriados vigentes.",
  "Pendiente",
);
scenario(
  "INT-007",
  httpPassed
    ? "PARCIAL"
    : http.some((test) => test.state === "FALLIDA")
      ? "FALLIDA"
      : "NO EJECUTADA",
  "k6 HTTP real: smoke 1 VU y carga gradual hasta 3 VU durante 4 minutos, tres cuentas ficticias y 60 actividades. No mide capacidad máxima ni todos los roles ni volumen de producción.",
  "evidencias/k6-load.json",
);
scenario(
  "INT-008",
  "NO EJECUTADA",
  "No se dispone aquí de una VM nueva y vacía para repetir instalación, esquema y persistencia tras reinicio. La prueba no sustituye ni altera la VM desplegada.",
  "Pendiente",
);
scenario(
  "INT-009",
  httpPassed ? "PARCIAL" : "NO EJECUTADA",
  "HTTP real: rechazo sin CSRF, login válido e inválido, cookie HttpOnly/SameSite, sesión y revocación al salir. Servidor aislado en loopback HTTP; falta verificar TLS, expiración y pestañas en navegador real.",
  "evidencias/backend-resultados.json",
);
scenario(
  "INT-010",
  httpPassed && workflowPassed ? "PARCIAL" : "NO EJECUTADA",
  "Oracle: LOGIN_FALLIDO de cuenta ficticia y ausencia de contraseña en el detalle; auditorías de servicios dentro de las pruebas. Falta recorrido completo de consulta y aislamiento en UI.",
  "evidencias/backend-resultados.json",
);
scenario(
  "INT-011",
  "NO EJECUTADA",
  "Aceptación y firmas requieren a los usuarios responsables; no se atribuye aprobación humana a pruebas automáticas.",
  "Pendiente",
);
function metrics(file) {
  if (!fs.existsSync(path.join(dir, file))) return null;
  const m = read(file).metrics;
  return {
    file,
    requests: m.http_reqs?.count,
    rps: m.http_reqs?.rate,
    iterations: m.iterations?.count,
    httpFailureRate: m.http_req_failed?.value,
    businessP95Ms: m.business_duration?.["p(95)"],
    businessP99Ms: m.business_duration?.["p(99)"],
    loginP95Ms: m.login_duration?.["p(95)"],
    rateLimited: m.rate_limited?.count,
    maxVus: m.vus?.max,
    thresholds: Object.fromEntries(
      Object.entries(m)
        .filter(([, value]) => value.thresholds)
        .map(([name, value]) => [
          name,
          Object.fromEntries(
            Object.entries(value.thresholds).map(([condition, failed]) => [
              condition,
              { passed: !failed },
            ]),
          ),
        ]),
    ),
  };
}
const result = {
  date: new Date().toISOString(),
  backendCollectedAt: back.collectedAt,
  scope:
    "Oracle real; fixtures ficticios con rollback o limpieza comprobada por ID. Secuencias consumidas no se revierten. Tareas automáticas de cierre y proveedor externo deshabilitadas en contextos de pruebas.",
  workflows: { tests: workflows.length, passed: workflowPassed },
  concurrency: { tests: concurrency.length, passed: concurrentPassed },
  http: { tests: http.length, passed: httpPassed },
  workload: {
    target: "Servidor Spring Boot local en puerto aleatorio, solo 127.0.0.1",
    generator: "k6 local en la misma computadora",
    database: "Oracle configurado en .env",
    vuMax: 3,
    duration: "4 minutos de carga gradual, más smoke y cierre",
    accounts: 3,
    activityFixtures: 60,
    roles: ["PRACTICANTE"],
    p95ThresholdMs: 1500,
    errorThreshold: "<1%",
    limits:
      "20000/IP, 500/usuario, 1000/login cada 60 s; solo servidor del test; configuración habitual conservada.",
  },
  smoke: metrics("k6-smoke.json"),
  load: metrics("k6-load.json"),
  cases,
};
if (!back.oracleExecuted) {
  result.scope = 'Sin integración Oracle ejecutada en esta recopilación. La referencia del origen está separada en referencia-original.';
  result.smoke = null; result.load = null;
}
for (const row of Object.values(cases)) {
  if (row.Estado === 'NO EJECUTADA' && row.Evidencia !== 'Pendiente') {
    row.Obtenido = 'No ejecutado en esta distribución durante la última validación. Para antecedentes consultar referencia-original; para repetir seguir pruebas/README.md.';
    row.Evidencia = 'Pendiente de ejecución en esta distribución';
  }
}
fs.writeFileSync(
  path.join(dir, "integracion-real.json"),
  JSON.stringify(result, null, 2) + "\n",
);
console.log(JSON.stringify({ workflowPassed, concurrentPassed, httpPassed }));
