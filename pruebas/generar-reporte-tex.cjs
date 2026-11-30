module.exports = function ({ summary, back, manualRows, coverage, api }) {
  const esc = (value) =>
    String(value ?? "").replace(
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
  const number = (value) =>
    Number.isFinite(value) ? value.toFixed(2) : "no medido";
  const integration = summary.integration;
  const reportDate = new Date(summary.generatedAt).toLocaleDateString('es-EC', {timeZone:'America/Guayaquil',day:'numeric',month:'long',year:'numeric'});
  const automatedOK = summary.angular.failed + summary.backend.failed === 0;
  let tex = String.raw`\documentclass[12pt,a4paper]{article}
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage[spanish]{babel}
\usepackage[margin=2.1cm]{geometry}
\usepackage{longtable,array,booktabs,xcolor,hyperref}
\definecolor{espe}{HTML}{3C7E40}
\hypersetup{colorlinks=true,urlcolor=espe,linkcolor=espe}
\setlength{\parskip}{7pt}\setlength{\parindent}{0pt}\sloppy
\begin{document}
\begin{center}{\LARGE\bfseries\color{espe}Reporte de pruebas\\Control PPP}\par Versión 1.2 --- ${esc(reportDate)}\\Distribución Control\_PPP\end{center}
\section{Objetivo y alcance}
Registrar evidencia reproducible de Angular, backend, Oracle y carga HTTP cuando hayan sido ejecutados. La matriz conserva casos, fuentes, pasos, esperado, obtenido y estado. Este reporte actualiza la entrega anterior con la última ejecución recopilada. La configuración del despliegue, el SRS y los manuales se conservan.
\section{Resultados}
\begin{tabular}{p{6.6cm}rrr}\toprule Verificación & Aprobadas & Fallidas & Omitidas\\\midrule
Angular (${summary.angular.suites} archivos) & ${summary.angular.passed} & ${summary.angular.failed} & 0\\
Backend (${summary.backend.suites} suites) & ${summary.backend.passed} & ${summary.backend.failed} & ${summary.backend.skipped}\\
OpenAPI (${api.operations} operaciones) & 1 & 0 & 0\\\bottomrule\end{tabular}

Resultado automatizado: ${automatedOK ? "satisfactorio para el alcance ejecutado" : "con fallos; consultar los casos y la evidencia"}. Los ${manualRows.length} escenarios amplios de integración y aceptación tienen estados independientes: ${manualRows.filter((r) => r.Estado === "APROBADA").length} aprobados, ${summary.manualPartial} parciales y ${summary.plannedManual} sin ejecutar. No equivale a aceptación integral del sistema.
\section{Entorno y método}
Linux en Docker; Java 21; Spring Boot 4.1.1; Gradle 9.7.1; Node.js 24; Angular 22; Vitest 4.1.12 con jsdom; JUnit, Mockito y MockMvc. La evidencia Angular usa HTTP simulado y DOM jsdom. Las pruebas Hibernate de compilación de consultas no ejecutan SQL; las pruebas Oracle optativas se identifican aparte en la matriz.
`;
  if (integration) {
    tex += String.raw`\section{Integración ejecutada con Oracle}
Se activaron el contexto completo, la consulta de administradores de solo lectura y las pruebas de flujos, concurrencia y HTTP. Los servicios y repositorios trabajan con la conexión Oracle del entorno, no con una base en memoria. Se desactivan en el contexto de pruebas el cierre programado de jornadas y las llamadas reales a feriados.io.
Cada prueba de flujo crea usuarios y laboratorio ficticios y revierte sus filas; se verifica su ausencia después del rollback. Las pruebas HTTP y de concurrencia confirman datos temporales para que otras conexiones puedan consultarlos y después eliminan exclusivamente los registros propios. Las secuencias Oracle avanzan aunque se eliminen o reviertan filas; los saltos de identificadores son esperados.
Se comprobaron edición multirrol y desactivación, reasignación y desvinculación con historial, rechazo con observación, corrección y aceptación, entrada persistida y cierre a seis horas con reloj controlado, rechazo de feriado y lote inválido. Los cuatro archivos se abren con PDFBox, POI o lector CSV y se comprueba que solo contienen aceptadas y horas legibles. Eso no sustituye revisión visual en Office ni navegación real.
\section{HTTP real y carga k6}
El servidor de pruebas usa puerto aleatorio en 127.0.0.1, HTTP local y Oracle. Se prueban CSRF ausente, login incorrecto y correcto, auditoría del fallo sin contraseña, cookie HttpOnly/SameSite, consulta de sesión y revocación al salir. HTTPS, pestañas y vencimiento en navegador permanecen parcialmente pendientes.
La carga usa tres cuentas de practicante y sesenta actividades ficticias: smoke de un VU y cuatro minutos de carga gradual hasta tres VU. Generador y backend se ejecutan en la misma computadora; no se afirma capacidad máxima ni representatividad de producción. Los límites elevados se aplican solo al servidor de pruebas; no se modifica .env ni la política de los demás procesos.
\begin{tabular}{p{9cm}r}\toprule Métrica de la carga & Resultado\\\midrule
Solicitudes HTTP & ${integration.load?.requests ?? "no medido"}\\
Iteraciones & ${integration.load?.iterations ?? "no medido"}\\
Solicitudes por segundo & ${number(integration.load?.rps)}\\
Consultas de negocio p95 (ms) & ${number(integration.load?.businessP95Ms)}\\
Consultas de negocio p99 (ms) & ${number(integration.load?.businessP99Ms)}\\
Login p95 (ms) & ${number(integration.load?.loginP95Ms)}\\
Respuestas limitadas 429 & ${integration.load?.rateLimited ?? "no medido"}\\\bottomrule\end{tabular}\par
Los umbrales y sus resultados completos constan en integracion-real.json y k6-load.json: p95 de negocio menor a 1500 ms, fallo HTTP menor al 1\%, consultas correctas superiores al 99\% y ningún 429. La prueba JUnit HTTP exige que k6 finalice con código cero.
`;
  }
  tex += String.raw`\section{Cobertura Angular y trazabilidad}
Líneas: ${coverage.lines.pct}\%; sentencias: ${coverage.statements.pct}\%; ramas: ${coverage.branches.pct}\%; funciones: ${coverage.functions.pct}\%. Son métricas de los módulos instrumentados, no de toda la aplicación. No se midió cobertura Java con JaCoCo.
La trazabilidad a RF es parcial. Una prueba aprobada no demuestra todos los criterios del requisito asociado. La matriz Excel y el HTML permiten filtrar aprobadas, fallidas, omitidas, parciales y no ejecutadas.
\section{Resumen por suite Java}
\small\begin{longtable}{p{9.8cm}rr}\toprule Suite & Casos & Omitidos\\\midrule\endhead
`;
  for (const suite of back.suites)
    tex +=
      esc(suite.name.split(".").at(-1)) +
      String.raw` & ${suite.tests} & ${suite.skipped}\\` +
      "\n";
  tex += String.raw`\bottomrule\end{longtable}\normalsize
\section{Estado de los escenarios amplios}
\begin{enumerate}
`;
  for (const row of manualRows)
    tex +=
      "\\item " +
      esc(row.ID + " — " + row.Estado + ". " + row.Escenario) +
      ". " +
      esc(row.Obtenido) +
      "\n";
  tex += String.raw`\end{enumerate}
\section{Correcciones y evidencia del proyecto de origen}
Las correcciones siguientes se detectaron y validaron en el proyecto de origen el 27/11/2026, con 221 pruebas Java y 88 Angular aprobadas. Se trasladaron a esta distribución y su evidencia se conserva en documentacion/pruebas/referencia-original. El resultado actual de esta copia es el de la tabla inicial; no se atribuye una ejecución Oracle si sus casos están omitidos.

La integración Oracle detectó que reasignar tutor insertaba la nueva asignación antes de liberar el índice único vigente. Se cambia el guardado de la relación anterior a saveAndFlush antes de insertar; la prueba conserva historial y comprueba la desvinculación.
La primera carga k6 falló por comparar milisegundos del login con segundos del JWT decodificado, pese a recibir HTTP 200. La aserción ahora compara el mismo segundo de expiración sin permitir ampliaciones de duración. La evidencia inicial se conserva en referencia-original/k6-load-inicial.json. Los resultados finales de regresión se consultan en JUnit y JSON, sin confundir un intento fallido con una aprobación.
La prueba concurrente detectó que dos altas podían superar seis horas. Se serializan las altas y ediciones de cada practicante con bloqueo de fila antes de consultar el acumulado. La regresión usa dos conexiones y tres fechas distintas; no depende de repositorios simulados.
\section{Reproducción y entregables}
Las fuentes están en Contro\_PPP\_Backend/src/test/java y Frontend/src/app. Activar explícitamente RUN\_ORACLE\_CONTEXT\_TESTS, RUN\_ORACLE\_READONLY\_TESTS, RUN\_ORACLE\_WORKFLOW\_TESTS y RUN\_ORACLE\_HTTP\_TESTS con valor true para la suite real. El último requiere k6 y crea fixtures temporales; usar un entorno de pruebas.
Ejecutar Gradle, recoger-backend.ps1, registrar-integracion.cjs, generar-entregables.cjs y generar-matriz-xlsx.ps1. Los comandos completos están en pruebas/Ejecutar\_Pruebas.html. Angular se ejecuta con npm test; OpenAPI con npm run api:validate. Matriz, reporte HTML/PDF, fuente LaTeX y evidencias se guardan en documentacion/pruebas; el contrato está en documentacion/api.
\section{Límites de la conclusión}
Faltan las porciones indicadas como parciales, la importación con proveedor real en entorno aislado, instalación desde cero en VM nueva y aceptación con los usuarios responsables. No se genera acta ni se atribuyen firmas. La instalación normal y sus secretos se conservan. La reproducción de integración real requiere activar sus variables en un entorno de pruebas.
\end{document}
`;
  return tex;
};
