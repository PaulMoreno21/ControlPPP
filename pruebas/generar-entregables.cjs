const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, ".."),
  dir = path.join(root, "documentacion/pruebas"),
  ev = path.join(dir, "evidencias");
const read = (p) =>
  JSON.parse(fs.readFileSync(p, "utf8").replace(/^\uFEFF/, ""));
const front = read(path.join(ev, "angular-resultados.json")),
  back = read(path.join(ev, "backend-resultados.json")),
  api = read(path.join(ev, "openapi-validacion.json"));
const coverage = read(
  path.join(ev, "cobertura-angular/coverage-summary.json"),
).total;
const integrationFile = path.join(ev, "integracion-real.json");
const integrationData = fs.existsSync(integrationFile)
  ? read(integrationFile)
  : null;
const integration =
  back.oracleExecuted > 0 &&
  integrationData?.backendCollectedAt === back.collectedAt
    ? integrationData
    : null;
const matrix = [];
const now = new Date().toISOString();
function area(name) {
  const rules = [
    [
      /OracleWorkflowIntegrationTest/,
      "Flujos con Oracle",
      "RF-08 a RF-32, RF-37, RF-38",
    ],
    [
      /OracleHttpLoadIntegrationTest/,
      "HTTP real y carga",
      "RF-01, RF-02, RF-04, RF-33, RF-46, RF-48",
    ],
    [/date-format/, "Fechas", "RF-22, RF-23"],
    [/managed-user|ManagedUser/, "Usuarios", "RF-08 a RF-12"],
    [/GeneralAdministrator/, "Administrador general", "RF-54"],
    [/FirstAdministrator/, "Primer administrador", "RF-50"],
    [/ActivityWorkday/, "Reglas de actividades", "RF-23 a RF-26"],
    [
      /ActivityTrainee|ActivityConsultation|activities|Activities/,
      "Actividades",
      "RF-22 a RF-31",
    ],
    [/TutorPending/, "Tutor ESPE", "RF-28"],
    [/attendance|Attendance/, "Jornadas", "RF-16 a RF-20"],
    [/Holiday|Feriados/, "Feriados", "RF-32"],
    [/Audit/, "Auditoría", "RF-33, RF-34, RF-39"],
    [/PracticeReport/, "Reportes", "RF-35, RF-48, RF-49"],
    [/Export|activity-report/, "Bitácora", "RF-37, RF-38, RF-49"],
    [/pagination|Pagination/, "Paginación", "RF-39"],
    [/Performance/, "Caché y asincronía", "RF-48, RF-49"],
    [/RateLimit/, "Control de solicitudes", "RF-46"],
    [/Password/, "Contraseñas y sesiones", "RF-40 a RF-44"],
    [
      /auth|Auth|Session|access/,
      "Autenticación y autorización",
      "RF-01, RF-02, RF-04, RF-45",
    ],
    [/Application/, "Contexto con Oracle", "RF-50"],
  ];
  return (
    rules.find((r) => r[0].test(name))?.slice(1) || [
      "General",
      "Revisión de trazabilidad pendiente",
    ]
  );
}
let n = 0;
for (const suite of front.testResults)
  for (const t of suite.assertionResults) {
    const [module, req] = area(suite.name);
    matrix.push({
      ID: "ANG-" + String(++n).padStart(3, "0"),
      Requisitos: req,
      Modulo: module,
      Nivel: "Unitaria Angular / TestBed",
      Escenario: t.fullName,
      Precondiciones:
        "Dependencias npm instaladas; TestBed; HTTP simulado cuando aplica.",
      Datos: "Datos ficticios y límites definidos en el archivo .spec.ts.",
      Pasos: "Ejecutar npm test en Frontend; ejecutar el caso identificado.",
      Esperado: "Todas las aserciones del escenario se cumplen.",
      Obtenido:
        t.status === "passed"
          ? "Aserciones cumplidas."
          : t.failureMessages?.join(" ") || t.status,
      Estado:
        t.status === "passed"
          ? "APROBADA"
          : t.status === "pending"
            ? "OMITIDA"
            : "FALLIDA",
      Evidencia: "evidencias/angular-junit.xml",
      Caso: t.fullName,
      Fuente: path.relative(root, suite.name).replaceAll("\\", "/"),
    });
  }
n = 0;
for (const t of back.cases) {
  const [module, req] = area(t.suite);
  let level = /repository/.test(t.suite)
    ? "Consulta Hibernate sin conexión"
    : "Unitaria Java / Mockito";
  if (
    /ApiRateLimit|CookieSessionSecurity|ManagedUserInputValidation|AuditPagination|HolidaySynchronizationController/.test(
      t.suite,
    )
  )
    level = "Integración web MockMvc";
  if (t.state === "OMITIDA") level = "Integración Oracle (optativa)";
  if (/Oracle|PracticasApplicationTests/.test(t.suite) && t.state !== "OMITIDA")
    level = /HttpLoad/.test(t.suite)
      ? "HTTP real, Oracle y k6"
      : "Integración Oracle real";
  matrix.push({
    ID: "BE-" + String(++n).padStart(3, "0"),
    Requisitos: req,
    Modulo: module,
    Nivel: level,
    Escenario: t.name.replace(/([a-z])([A-Z])/g, "$1 $2"),
    Precondiciones:
      t.state === "OMITIDA"
        ? "Oracle de pruebas disponible y variable de activación específica."
        : "JDK 21; Gradle; colaboradores simulados o Hibernate sin conexión.",
    Datos: "Fixtures y valores límite definidos en el test Java.",
    Pasos: "Ejecutar gradlew.bat test; localizar suite y nombre del caso.",
    Esperado: "Aserciones del escenario se cumplen sin fallos.",
    Obtenido:
      t.state === "APROBADA"
        ? "JUnit: sin fallos ni errores."
        : t.state === "OMITIDA"
          ? "No ejecutado: condición de entorno no activada."
          : "Consultar evidencia de fallo.",
    Estado: t.state,
    Evidencia: "evidencias/backend-resultados.json",
    Caso: t.suite + " :: " + t.name,
    Fuente:
      "Backend/src/test/java/" +
      t.suite.replaceAll(".", "/") +
      ".java",
  });
}
matrix.push({
  ID: "API-001",
  Requisitos: "Contrato API; RF implementados",
  Modulo: "OpenAPI",
  Nivel: "Validación estática",
  Escenario:
    "Estructura, referencias, identificadores, rutas y CSRF del contrato",
  Precondiciones: "Dependencias npm instaladas.",
  Datos: `${api.operations} operaciones y ${api.schemas} esquemas.`,
  Pasos: "En Frontend: npm run api:validate.",
  Esperado: "Contrato válido; JSON y YAML equivalentes.",
  Obtenido: api.checks.join("; "),
  Estado: "APROBADA",
  Evidencia: "evidencias/openapi-validacion.json",
  Caso: "validar-openapi.cjs",
  Fuente: "pruebas/validar-openapi.cjs",
});
const manual = [
  [
    "RF-08 a RF-15, RF-54",
    "Usuarios y asignaciones",
    "Alta y edición por rol, aislamiento de laboratorios y un tutor vigente",
    "Crear cuentas de prueba de cada rol; modificar, desactivar y reasignar; intentar acceder a otro laboratorio.",
    "Persistencia correcta; sin permisos fuera de ámbito; historial conservado.",
  ],
  [
    "RF-16 a RF-20",
    "Jornadas",
    "Entrada, salida y recuperación de cierre automático en Oracle",
    "Registrar entrada, reiniciar servidor, consultar después de seis horas y verificar Oracle.",
    "Una jornada, cierre en entrada + 6 h en el mismo día; tabla refleja persistencia.",
  ],
  [
    "RF-23 a RF-26",
    "Actividades",
    "Transacción de lote y concurrencia sobre seis horas",
    "Con 5 h existentes lanzar dos altas simultáneas de 1 h y comprobar los registros finales.",
    "Máximo 6 h y sin inserciones parciales.",
  ],
  [
    "RF-27 a RF-30",
    "Revisión de tutor",
    "Ciclo completo de envío, rechazo, observación, corrección y aceptación",
    "Dos navegadores con practicante y tutor; enviar, rechazar con comentario, corregir y aceptar.",
    "Avisos y comentario visibles; contadores correctos; una decisión vigente.",
  ],
  [
    "RF-37, RF-38",
    "Bitácora",
    "Contenido real de PDF, XLSX, DOCX y CSV",
    "Crear actividades aceptadas, rechazadas y pendientes en dos meses; descargar y abrir los cuatro formatos.",
    "Solo aceptadas; fechas y horas legibles; rango inicial desde primera práctica.",
  ],
  [
    "RF-32",
    "Feriados",
    "Precarga anual real y preservación de correcciones",
    "En entorno aislado autorizar proveedor y configurar clave; importar, editar y reiniciar.",
    "Una importación y evento resumen anual; no sobrescribe correcciones.",
  ],
  [
    "RF-39, RF-48, RF-49",
    "Rendimiento",
    "Prueba de carga con datos representativos",
    "Ejecutar plan pruebas/k6 con cuentas ficticias en entorno autorizado; registrar parámetros, percentiles y errores.",
    "Evaluar umbrales del plan y separar respuestas 429 esperadas.",
  ],
  [
    "RF-50",
    "Despliegue",
    "Instalación limpia siguiendo README",
    "Crear VM y volúmenes de prueba; inicializar esquema y primer administrador por consola.",
    "Servicios saludables, login operativo y datos persistentes tras reinicio.",
  ],
  [
    "RF-01, RF-02, RF-04, RF-45",
    "Sesiones",
    "Cookies, CSRF y vencimiento entre navegadores reales",
    "Verificar cookies HTTPS, pestañas simultáneas, expiración y cierre de sesión en navegador.",
    "HttpOnly, Secure y política CSRF correctas; sin sesión residual.",
  ],
  [
    "RF-33, RF-34",
    "Auditoría",
    "Evidencia y aislamiento con datos reales de prueba",
    "Provocar login fallido, cambio de usuario, exportación, revisión y cierre; consultar por rango.",
    "Eventos legibles sin datos sensibles y paginación correcta.",
  ],
  [
    "RF implementados; criterios CA aplicables",
    "Aceptación",
    "Aceptación de usuarios por rol",
    "Realizar recorrido aprobado con responsables y registrar observaciones y firmas.",
    "Acta y criterios aprobados por usuarios; sin atribuir aprobación automática.",
  ],
];
manual.forEach(([req, module, title, steps, expected], i) =>
  matrix.push({
    ID: "INT-" + String(i + 1).padStart(3, "0"),
    Requisitos: req,
    Modulo: module,
    Nivel: "Integración real / aceptación / carga",
    Escenario: title,
    Precondiciones:
      "Entorno aislado autorizado; cuentas y datos de prueba; responsables disponibles.",
    Datos: "Preparar fixtures sin datos personales de producción.",
    Pasos: steps,
    Esperado: expected,
    Obtenido: "Sin ejecución ni evidencia real en esta entrega.",
    Estado: "NO EJECUTADA",
    Evidencia: "Pendiente",
    Caso: "Plan manual",
    Fuente: "documentacion/SRS.md (referencia; sin modificaciones)",
  }),
);
for (const row of matrix) {
  if (integration?.cases?.[row.ID])
    Object.assign(row, integration.cases[row.ID]);
  if (row.ID.startsWith("BE-") && row.Nivel.includes("Oracle")) {
    row.Precondiciones =
      "Oracle levantado y conexión .env configurada; variables de activación de pruebas Oracle.";
    row.Datos =
      "Fixtures ficticios; rollback por caso o limpieza por IDs exclusivos. Consulta global de administradores de solo lectura.";
  }
}
const manualRows = matrix.filter((row) => row.ID.startsWith("INT-"));
const count = (rows, state) => rows.filter((x) => x.Estado === state).length;
const summary = {
  generatedAt: now,
  projectRoot: root,
  angular: {
    tests: front.numTotalTests,
    passed: front.numPassedTests,
    failed: front.numFailedTests,
    suites: front.testResults.length,
    start: new Date(front.startTime).toISOString(),
    coverage,
  },
  backend: {
    tests: back.cases.length,
    passed: back.cases.filter((x) => x.state === "APROBADA").length,
    failed: back.cases.filter((x) => x.state === "FALLIDA").length,
    skipped: back.cases.filter((x) => x.state === "OMITIDA").length,
    suites: back.suites.length,
  },
  api,
  plannedManual: manualRows.filter((row) => row.Estado === "NO EJECUTADA")
    .length,
  manualTotal: manualRows.length,
  manualPartial: manualRows.filter((row) => row.Estado === "PARCIAL").length,
  integration,
  totalMatrix: matrix.length,
  statusCounts: Object.fromEntries(
    ["APROBADA", "FALLIDA", "OMITIDA", "PARCIAL", "NO EJECUTADA"].map((s) => [
      s,
      count(matrix, s),
    ]),
  ),
};
fs.writeFileSync(
  path.join(dir, "Matriz_Pruebas.json"),
  JSON.stringify(matrix, null, 2) + "\n",
);
fs.writeFileSync(
  path.join(ev, "resumen-ejecucion.json"),
  JSON.stringify(summary, null, 2) + "\n",
);
const keys = Object.keys(matrix[0]),
  csv = (s) => '"' + String(s ?? "").replaceAll('"', '""') + '"';
fs.writeFileSync(
  path.join(dir, "Matriz_Pruebas.csv"),
  "\uFEFF" +
    [
      keys.map(csv).join(";"),
      ...matrix.map((row) => keys.map((k) => csv(row[k])).join(";")),
    ].join("\r\n"),
);
const esc = (x) =>
  String(x ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const allPassed = summary.angular.failed + summary.backend.failed === 0;
const statTable =
  "<table><tr><th>Verificación</th><th>Aprobadas</th><th>Fallidas</th><th>Omitidas</th></tr><tr><td>Angular (" +
  summary.angular.suites +
  " archivos)</td><td>" +
  summary.angular.passed +
  "</td><td>" +
  summary.angular.failed +
  "</td><td>" +
  front.numPendingTests +
  "</td></tr><tr><td>Backend (" +
  summary.backend.suites +
  " suites)</td><td>" +
  summary.backend.passed +
  "</td><td>" +
  summary.backend.failed +
  "</td><td>" +
  summary.backend.skipped +
  "</td></tr><tr><td>OpenAPI: " +
  api.operations +
  " operaciones</td><td>1 contrato</td><td>0</td><td>Validación estática</td></tr></table><p>Escenarios amplios: " +
  manualRows.filter((r) => r.Estado === "APROBADA").length +
  " aprobados, " +
  summary.manualPartial +
  " parciales y " +
  summary.plannedManual +
  " sin ejecutar.</p>";
const procedures =
  "<p>Desde Frontend: <code>npm ci</code>, <code>npm test</code> y <code>npm run api:validate</code>.</p><p>Desde Backend en PowerShell, con Oracle configurado en .env:</p><pre>$env:GRADLE_USER_HOME = Join-Path (Get-Location).Path &#39;.gradle-home&#39;\n$env:RUN_ORACLE_CONTEXT_TESTS = &#39;true&#39;\n$env:RUN_ORACLE_READONLY_TESTS = &#39;true&#39;\n$env:RUN_ORACLE_WORKFLOW_TESTS = &#39;true&#39;\n$env:RUN_ORACLE_HTTP_TESTS = &#39;true&#39;\n.\\gradlew.bat test --rerun-tasks --no-daemon</pre><p>La última opción necesita k6 instalado. En Linux se pueden pasar estas variables al comando ./gradlew. Sin activación explícita las pruebas Oracle se omiten. Los contextos de prueba desactivan sincronización externa y cierre programado; las pruebas de flujo revierten sus filas y las de HTTP/concurrencia limpian fixtures propios. Las secuencias avanzan.</p><p>Desde la raíz de esta distribución, después de la ejecución:</p><pre>powershell -ExecutionPolicy Bypass -File pruebas/recoger-backend.ps1\nnode pruebas/registrar-integracion.cjs\nnode pruebas/generar-entregables.cjs\npowershell -ExecutionPolicy Bypass -File pruebas/generar-matriz-xlsx.ps1\nnode pruebas/verificar-entregables.cjs</pre><p>En Linux ejecutar los .ps1 con PowerShell 7 (pwsh). La fuente Reporte_Pruebas.tex se compila con pdflatex; los auxiliares pueden guardarse en .local/pruebas-pdf. OpenAPI se regenera con generar-openapi.cjs, validar-openapi.cjs y documentar-api.cjs. No se cambia la copia de distribución.</p>";
const caveats =
  "<p>Resultado automatizado: " +
  (allPassed
    ? "satisfactorio para los escenarios ejecutados"
    : "con fallos; consultar evidencia") +
  ". No constituye aceptación integral. MockMvc comprueba integración web local; HttpTestingController simula HTTP. Las pruebas Hibernate de compilación no ejecutan SQL. " +
  (integration
    ? "La ejecución actual incluye Oracle real, transacciones independientes y HTTP real con k6. Las filas ficticias se revierten o eliminan y las secuencias avanzan."
    : "Esta recopilación no contiene evidencia vigente de integración completa; revisar los estados individuales.") +
  "</p><p>Cobertura Angular: líneas " +
  coverage.lines.pct +
  "%, sentencias " +
  coverage.statements.pct +
  "%, ramas " +
  coverage.branches.pct +
  "%, funciones " +
  coverage.functions.pct +
  "%. Solo corresponde a los módulos instrumentados, no a todo el frontend. No se midió JaCoCo.</p><p>La matriz distingue las verificaciones parciales. Persisten porciones de pruebas de navegador, proveedor real, VM nueva y aceptación humana. La relación con requisitos es parcial. No se modifican SRS, manuales ni la copia.</p>";
let html = `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Reporte de pruebas Control PPP</title><style>body{font:17px/1.6 system-ui;max-width:1200px;margin:auto;padding:24px;color:#202b22}h1,h2{color:#3c7e40}table{width:100%;border-collapse:collapse;font-size:15px}td,th{padding:9px;border:1px solid #aaa;text-align:left;vertical-align:top}th{background:#3c7e40;color:white}pre{background:#eee;padding:14px;overflow:auto}input,select{font:inherit;padding:8px;margin:8px}details{padding:10px;border-bottom:1px solid #ccc}.pending{color:#805500}</style><h1>Reporte de pruebas — Control PPP</h1><p>Fecha: ${esc(now)}. Versión 1.2. Distribución Control_PPP Contro_PPP. Evidencia de ejecución local.</p><h2>Resultados</h2>${statTable}<h2>Alcance y limitaciones</h2>${caveats}<h2>Entorno y método</h2><p>Linux en Docker, JDK 21, Spring Boot 4.1.1, Gradle 9.7.1, Node.js 24, Angular 22 y Vitest 4.1.12 con jsdom. Pruebas Java JUnit 5/Mockito/MockMvc. Datos ficticios y servicios externos simulados. Se resolvieron restricciones de acceso del entorno ejecutando las herramientas con permisos de lectura del desarrollador; el cambio funcional de reasignación se verifica por regresión.</p><h2>Integración real y carga</h2>${integration ? "<pre>" + esc(JSON.stringify(integration, null, 2)) + "</pre>" : "<p>Sin evidencia vigente de esta ejecución.</p>"}<h2>Reproducción</h2>${procedures}<h2>Procedencia de los resultados</h2><p>La evidencia del proyecto de origen del 27/11/2026 (221 Java, 88 Angular y carga k6) está separada en <a href="referencia-original/Reporte_Pruebas.pdf">referencia-original/Reporte_Pruebas.pdf</a>. El reporte actual describe esta copia. Las omisiones actuales no eliminan aquel antecedente ni lo convierten en una prueba en el servidor de destino.</p><h2>Entregables</h2><ul><li><a href="Matriz_Pruebas.xlsx">Matriz Excel</a>, <a href="Matriz_Pruebas.csv">CSV</a> y <a href="Matriz_Pruebas.json">JSON</a>.</li><li><a href="Reporte_Pruebas.pdf">Reporte PDF</a> y fuente Reporte_Pruebas.tex.</li><li><a href="evidencias/angular-junit.xml">JUnit Angular</a>; <a href="evidencias/backend-resultados.json">resultados Java</a>; <a href="evidencias/openapi-validacion.json">validación OpenAPI</a>.</li><li><a href="evidencias/cobertura-angular/index.html">Cobertura Angular</a> y <a href="evidencias/resumen-ejecucion.json">resumen verificable</a>.</li><li><a href="../api/API_Control_PPP.html">Documentación API sin conexión</a>.</li></ul><h2>Casos y trazabilidad</h2><label>Buscar <input id="search" placeholder="ID, requisito o escenario"></label><label>Estado <select id="state"><option value="">Todos</option>${Object.keys(
  summary.statusCounts,
)
  .map((s) => "<option>" + s + "</option>")
  .join(
    "",
  )}</select></label><p id="counter"></p><div id="cases"></div><script type="application/json" id="data">${JSON.stringify(matrix).replaceAll("<", "\\u003c")}</script><script>const data=JSON.parse(document.getElementById('data').textContent);const e=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));function render(){const text=document.getElementById('search').value.toLowerCase(),state=document.getElementById('state').value;const rows=data.filter(r=>(!state||r.Estado===state)&&Object.values(r).join(' ').toLowerCase().includes(text));document.getElementById('counter').textContent=rows.length+' de '+data.length+' casos';document.getElementById('cases').innerHTML=rows.map(r=>'<details><summary>'+e(r.ID+' · '+r.Estado+' · '+r.Escenario)+'</summary><table>'+Object.entries(r).map(([k,v])=>'<tr><th>'+e(k)+'</th><td>'+e(v)+'</td></tr>').join('')+'</table></details>').join('');}document.getElementById('search').addEventListener('input',render);document.getElementById('state').addEventListener('change',render);render();</script></html>`;
fs.writeFileSync(path.join(dir, "Reporte_Pruebas.html"), html);
const tex = (x) =>
  String(x).replace(
    /([\\{}%$&#_^~])/g,
    (c) =>
      ({
        "\\": "\\textbackslash{}",
        "{": "\\{",
        "}": "\\}",
        "%": "\\%",
        $: "\\$",
        "&": "\\&",
        "#": "\\#",
        _: "\\_",
        "^": "\\textasciicircum{}",
        "~": "\\textasciitilde{}",
      })[c],
  );
const latex = require("./generar-reporte-tex.cjs")({
  summary,
  back,
  manualRows,
  coverage,
  api,
});
fs.writeFileSync(path.join(dir, "Reporte_Pruebas.tex"), latex);
fs.writeFileSync(
  path.join(root, "pruebas/Ejecutar_Pruebas.html"),
  '<!doctype html><html lang="es"><meta charset="utf-8"><title>Ejecutar pruebas Control PPP</title><body style="font:18px/1.6 system-ui;max-width:950px;margin:auto;padding:24px"><h1>Ejecutar pruebas de esta distribución</h1>' +
    procedures +
    '<p><a href="../documentacion/pruebas/Reporte_Pruebas.html">Reporte y matriz</a>. Tras actualizar el contrato, volver a ejecutar el validador. La copia de distribución no se modifica.</p></body></html>',
);
console.log(
  JSON.stringify({
    angular: summary.angular.passed,
    backend: summary.backend.passed,
    skipped: summary.backend.skipped,
    matrix: matrix.length,
    manual: manual.length,
  }),
);
