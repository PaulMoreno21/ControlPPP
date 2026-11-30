# Pruebas reproducibles de Control PPP

Estos procedimientos se ejecutan desde la raíz del repositorio: `Backend`, `Frontend`, `compose.yaml` y este directorio. La instalación y operación normal se explican en el README principal. Las pruebas son opcionales y no se ejecutan al iniciar los servicios de producción.

## Documentación y procedencia

- `documentacion/api/openapi.yaml` y `openapi.json`: contrato de la API. `API_Control_PPP.html` se abre sin conexión.
- `documentacion/pruebas/Matriz_Pruebas.xlsx`: casos y estados; también CSV/JSON.
- `documentacion/pruebas/Reporte_Pruebas.pdf` y `.html`: resultados, alcance y limitaciones; fuente `.tex` para regeneración.
- `documentacion/pruebas/evidencias`: resultados de la última ejecución recopilada en esta distribución.
- `documentacion/pruebas/referencia-original`: evidencia del proyecto de origen del 27/11/2026. Sus 221 pruebas Java y 88 Angular aprobadas son un antecedente; no significan que se hayan ejecutado en tu servidor. El reporte y el resumen indican su procedencia.

La matriz distingue aprobadas, fallidas, omitidas, parciales y no ejecutadas. No se presenta la carga pequeña como capacidad máxima ni la automatización como aceptación de usuarios.

## Opción A: Docker, sin instalar Java ni Node en el anfitrión

Completa primero la preparación de configuración y secretos del README principal. Usa un entorno de pruebas para los escenarios Oracle. No es necesario publicar el puerto de Oracle: las pruebas acceden por la red interna de Compose.

### Angular, compilación y OpenAPI

```sh
docker compose -f compose.yaml -f compose.pruebas.yaml --profile pruebas run --rm pruebas-frontend
```

Instala las dependencias desde el lockfile, ejecuta Angular, compila el frontend y valida OpenAPI. Los resultados JUnit/JSON y la cobertura quedan en `documentacion/pruebas/evidencias`. Las dependencias del contenedor se guardan en un volumen propio; los resultados permanecen en la carpeta del repositorio.

### Backend sin pruebas Oracle

```sh
docker compose -f compose.yaml -f compose.pruebas.yaml --profile pruebas run --rm --build --no-deps pruebas-backend
```

Las variables de activación permanecen en `false`: se ejecutan las pruebas unitarias y web simuladas y se omiten las que requieren Oracle. Esta omisión es esperada para este comando. El contenedor monta los secretos existentes sin imprimirlos ni incorporarlos a su imagen.

### Suite completa con Oracle y k6

Primero inicia Oracle en el entorno de pruebas:

```sh
docker compose -f compose.yaml up -d --wait --wait-timeout 900 oracle
```

Después ejecuta:

```sh
docker compose -f compose.yaml -f compose.pruebas.yaml --profile pruebas run --rm --build -e RUN_ORACLE_CONTEXT_TESTS=true -e RUN_ORACLE_READONLY_TESTS=true -e RUN_ORACLE_WORKFLOW_TESTS=true -e RUN_ORACLE_HTTP_TESTS=true pruebas-backend
```

La imagen incluye JDK 21 y k6. El test HTTP inicia su propio servidor en loopback y puerto aleatorio dentro del contenedor; no necesita publicar otro puerto. Ejecuta smoke de un usuario y cuatro minutos de carga gradual hasta tres usuarios. Genera tres cuentas y sesenta actividades ficticias y comprueba la limpieza al terminar. Los flujos usan rollback; concurrencia y HTTP confirman datos temporales y eliminan únicamente sus propios IDs. Las secuencias Oracle avanzan aunque las filas se reviertan o eliminen.

En los contextos de prueba se desactivan el cierre programado de jornadas y las llamadas reales al proveedor de feriados. Los límites elevados de solicitudes y las cookies HTTP de la carga se aplican solo al servidor del test. No modifican `.env` ni la configuración de los servicios normales. Si se interrumpe el proceso de forma forzada, revisa los fixtures del test antes de repetir; no borres datos por rangos generales.

Resultados Java: `Backend/build/reports/tests/test/index.html` y `Backend/build/test-results/test/TEST-*.xml`. Métricas de carga: `documentacion/pruebas/evidencias/k6-smoke.json` y `k6-load.json`.

La primera ejecución necesita Internet para descargar imágenes y dependencias. Reserva recursos para los contenedores de prueba además de Oracle; puedes ejecutar frontend y backend uno después del otro. Estos comandos no ejecutan `down -v` ni eliminan la base.

## Opción B: herramientas nativas

Necesitas JDK 21, Node.js 24 con npm y, para la suite HTTP, k6 2.x. En `Frontend`:

```sh
npm ci
npm test
npm run build
npm run api:validate
```

En `Backend`, ejecuta `./gradlew test --no-daemon` (Linux) o `.\gradlew.bat test --no-daemon` (PowerShell). Las pruebas Oracle están desactivadas por defecto.

Para activarlas nativamente, prepara `Backend/.env` a partir de `.env.example` con una base de pruebas accesible desde Java. Oracle de la instalación Docker no publica su puerto por defecto: usa la opción Docker anterior o una conexión de pruebas que ya sea accesible. No copies secretos del proyecto de origen ni publiques el archivo `.env`.

Ejemplo PowerShell, desde `Backend`:

```powershell
$env:GRADLE_USER_HOME = Join-Path (Get-Location).Path '.gradle-home'
$env:RUN_ORACLE_CONTEXT_TESTS = 'true'
$env:RUN_ORACLE_READONLY_TESTS = 'true'
$env:RUN_ORACLE_WORKFLOW_TESTS = 'true'
$env:RUN_ORACLE_HTTP_TESTS = 'true'
.\gradlew.bat test --rerun-tasks --no-daemon
```

En Linux:

```sh
RUN_ORACLE_CONTEXT_TESTS=true RUN_ORACLE_READONLY_TESTS=true RUN_ORACLE_WORKFLOW_TESTS=true RUN_ORACLE_HTTP_TESTS=true GRADLE_USER_HOME="$PWD/.gradle-home" ./gradlew test --rerun-tasks --no-daemon
```

## Regenerar matriz y reporte

Después de ejecutar las pruebas, necesitas Node con las dependencias de desarrollo de `Frontend` instaladas y PowerShell 7 para los generadores `.ps1` en Linux. En Windows se puede usar Windows PowerShell. Desde la raíz:

```sh
pwsh -File pruebas/recoger-backend.ps1
node pruebas/registrar-integracion.cjs
node pruebas/generar-entregables.cjs
pwsh -File pruebas/generar-matriz-xlsx.ps1
node pruebas/verificar-entregables.cjs
```

En Windows, puedes sustituir `pwsh -File` por `powershell -NoProfile -ExecutionPolicy Bypass -File`. MiKTeX o TeX Live se requieren únicamente para regenerar el PDF desde `documentacion/pruebas/Reporte_Pruebas.tex`; compílalo dos veces con `pdflatex`. Los auxiliares pueden guardarse en `.local/pruebas-pdf` y el PDF final en `documentacion/pruebas`.

Los reportes se generan con los resultados recopilados: si omites Oracle, deben indicar esa omisión. La evidencia de una carga anterior no se considera vigente automáticamente. No elimines la referencia del origen al generar nuevos resultados.

## Qué falta validar fuera de esta suite

Consulta cada caso parcial o no ejecutado de la matriz. El proveedor real requiere un calendario aislado; instalar desde cero necesita una VM nueva; aceptación y firmas requieren a los responsables. Las pruebas HTTP no sustituyen navegación real con HTTPS, múltiples pestañas ni revisión visual de Office. La carga de tres practicantes no certifica producción ni todos los roles.

## Comprobación de esta distribución — 30/11/2026

Se ejecutaron los comandos Docker de esta guía: 88 pruebas Angular y 206 Java aprobadas, sin fallos; frontend compilado y OpenAPI validado (61 operaciones). JUnit informa 12 casos Oracle omitidos al no activar sus variables y no estar la base iniciada; los grupos parametrizados se expanden al habilitarlos. Las imágenes de prueba se construyeron y k6 ejecutó su comando version. Los resultados están en evidencias/validacion-distribucion.json. La integración Oracle y carga anteriores se conservan únicamente como referencia del origen; para repetirlas usa el comando completo de esta guía.
