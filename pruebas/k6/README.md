# Pruebas HTTP de carga con k6 — Control PPP

Estos archivos pertenecen al proyecto Control_PPP. No forman parte de la copia de despliegue.

`carga.js` simula consultas autenticadas por rol contra la API. Primero verifica el flujo con `smoke`; después usa `load` para carga gradual o `stress` para explorar degradación. No ejecuta navegadores ni mide renderizado de Angular. Es un modelo de usuarios con espera entre recorridos: si el servidor se vuelve lento, también baja la frecuencia de peticiones por usuario.

El script no crea, elimina ni revisa actividades; tampoco registra asistencia ni cambia usuarios. **El login y el logout sí pueden generar auditoría y sesiones.** Usa cuentas LOCAL exclusivas de prueba en un entorno autorizado, con datos representativos y al menos una cuenta diferente por VU. La cantidad y proporción de roles dependen del archivo de usuarios, no de porcentajes inventados por el script.

## 1. Preparación

Instala k6 en el equipo generador y comprueba `k6 version`. La verificación de estos archivos se realizó con k6 2.0.0. Ejecuta los comandos de esta guía desde `pruebas/k6`.

Prepara `usuarios.json` copiando `usuarios.example.json` **si no existe ya**. En PowerShell:

```powershell
if (Test-Path usuarios.json) { throw 'Conserva y revisa el archivo existente.' }
Copy-Item usuarios.example.json usuarios.json
```

En Linux:

```sh
cp -n usuarios.example.json usuarios.json
```

Completa correos, contraseñas y roles con cuentas existentes. Las cuentas deben estar activas y haber cambiado cualquier contraseña temporal. `role` selecciona el recorrido y debe pertenecer a la cuenta; si se omite, se elige uno de sus roles reconocidos. El ejemplo no crea cuentas y sus marcadores se rechazan antes de enviar tráfico. Para 100 VU se necesitan 100 correos distintos. Las primeras cuentas del arreglo son las utilizadas al aumentar la carga.

El archivo privado `usuarios.json`, sus variantes `usuarios.*.json` y `resultados/` están excluidos de Git. No agregues contraseñas reales al ejemplo ni publiques un archivo `k6 archive`: puede incluir los datos cargados. No actives depuración HTTP que exponga cookies o credenciales.

Configura `BASE_URL` con el origen del servidor, sin `/api/v1`. Ejemplos:

- Backend local: `http://localhost:8080`, con cookies no seguras habilitadas únicamente para desarrollo HTTP y Oracle operativo.
- Instalación HTTPS: `https://control-ppp.ejemplo.edu.ec` o su IP/DNS real, con el certificado correspondiente.
- Desde otro equipo, `localhost` identifica el generador de carga: utiliza la dirección real del servidor.

Con un certificado de pruebas, establece la confianza en el generador. Alternativamente, solo para una prueba controlada con tu certificado autofirmado, añade `-e INSECURE_TLS=true`; esto desactiva su validación para esa ejecución. Por defecto se verifica TLS.

## 2. Verificación inicial: un usuario y un recorrido

```sh
k6 run --no-usage-report -e BASE_URL=http://localhost:8080 -e PROFILE=smoke carga.js
```

`smoke` ejecuta por defecto **1 VU y 1 recorrido**, con máximo de dos minutos. Es una comprobación del flujo, no una medición de capacidad. No uses `--vus`, `--duration` o `--stage` para modificar este archivo: sus escenarios se configuran mediante las variables siguientes.

Cada VU obtiene CSRF, inicia sesión con `X-XSRF-TOKEN` y usa su propia cookie HttpOnly `PPP_SESSION`. El servidor no devuelve un token utilizable en el JSON. Las cookies se conservan entre iteraciones y la sesión se renueva antes de vencer; no se guardan tokens en archivos ni se registran en consola.

Por defecto se reutiliza la sesión para no convertir toda la prueba en un benchmark de BCrypt. Cada VU comunica actividad mediante POST /api/v1/auth/activity como máximo una vez cada 30 segundos entre recorridos; las lecturas solas no renuevan la sesión. Se respetan ambos vencimientos y se vuelve a ingresar cuando corresponde: 15 minutos de inactividad y máximo absoluto de 8 horas por defecto. k6 no dispone aquí de limpieza garantizada por VU al finalizar: las sesiones que queden abiertas vencen tras el tiempo de inactividad restante. `-e LOGOUT_EACH_ITERATION=true` realiza un logout al terminar cada recorrido, pero también añade nuevos logins en cada iteración; una interrupción forzada todavía puede dejar una sesión hasta su vencimiento. No se hacen cambios administrativos para limpiar sesiones de otros usuarios.

## 3. Preparar los límites del entorno de carga

La aplicación limita por defecto 300 solicitudes/IP/minuto, 120/usuario/minuto y 10 logins/IP/minuto. Muchos VU desde una máquina comparten IP y pueden recibir `429` antes de alcanzar la capacidad del servidor.

Para una prueba de capacidad, prepara límites adecuados **en el entorno aislado de pruebas**, manteniendo los valores normales en el resto de entornos. Como punto de partida para hasta 100 VU y los tiempos de espera por defecto:

```properties
RATE_LIMIT_IP_REQUESTS=20000
RATE_LIMIT_USER_REQUESTS=500
RATE_LIMIT_LOGIN_REQUESTS=1000
```

Estos valores se aplican **al proceso del Backend**, no al comando k6. En ejecución nativa puedes establecerlos en el entorno que inicia Java o en `Backend/.env`, conservando sus credenciales. Reinicia el Backend para aplicarlos. En Docker deben declararse en `environment` del servicio Backend mediante la configuración aprobada para esa instalación; ponerlos solo en el `.env` raíz no los transmite si Compose no los referencia. El script no modifica configuración del servidor, no suplanta IP con cabeceras y no deshabilita controles de seguridad.

`RATE_LIMITS_PREPARED=true` es una confirmación del operador, no una forma de saltarse los límites. Se exige antes de enviar tráfico con más de un VU o con perfiles `load`/`stress`. Revisa sus valores y restáuralos al terminar según el procedimiento del entorno. Si hay varios generadores/VU adicionales, recalcula los presupuestos. Una prueba con los límites normales es válida para medir el comportamiento bajo esa política, pero no demuestra la capacidad máxima de Oracle/Backend.

## 4. Carga gradual y estrés

Con las cuentas necesarias y el Backend de pruebas preparado:

```sh
k6 run --no-usage-report -e BASE_URL=https://SERVIDOR -e PROFILE=load -e MAX_VUS=100 -e RATE_LIMITS_PREPARED=true carga.js
```

`load`: 30 s hasta el 10 % de VU, 1 min hasta el 25 %, 1 min hasta el 50 %, 1 min hasta el máximo y 30 s de descenso. Duración nominal: 4 minutos, más preparación y cierre gradual. Por defecto el máximo es 100 VU; ajusta `MAX_VUS` al alcance autorizado.

```sh
k6 run --no-usage-report -e BASE_URL=https://SERVIDOR -e PROFILE=stress -e MAX_VUS=200 -e RATE_LIMITS_PREPARED=true carga.js
```

`stress`: ascensos de 30 s al 25 %, 50 % y 75 %, 2 min hasta el máximo y 30 s de descenso. Duración nominal: 4 minutos. Necesita cuentas y límites dimensionados para ese máximo. Un fallo de umbral puede ser el resultado buscado al encontrar degradación; no es un resultado de aprobación.

| Variable | Valor predeterminado / uso |
| --- | --- |
| `MODE` | `capacity`; alternativa `rate-limit`. |
| `PROFILE` | `smoke`; también `load` y `stress`. |
| `BASE_URL` | Obligatoria, origen HTTP/HTTPS. |
| `USERS_FILE` | `./usuarios.json`, relativo al script. |
| `MAX_VUS` | 1 en smoke, 100 en load, 200 en stress; máximo permitido por este archivo: 1000. |
| `THINK_SECONDS` | 5; pausa aleatoria entre 5 y 10 segundos por recorrido. |
| `PAGE_SIZE`, `MAX_PAGES` | 15 registros y hasta 5 páginas alternadas cuando existen. |
| `FROM`, `TO` | ISO `yyyy-mm-dd`; administración usa por defecto los últimos 30 días de Guayaquil. Practicantes usan su rango histórico inicial, salvo que se indique una de estas variables. Separación máxima configurable en esta prueba: 366 días. |
| `P95_MS` | 1500 ms para consultas; login usa el doble. Son objetivos iniciales, deben acordarse para el despliegue. |
| `INSECURE_TLS` | `false`; `true` solo para el certificado de pruebas verificado por el operador. |
| `LOGOUT_EACH_ITERATION` | `false`; `true` añade logout/login por recorrido. |

Las cuentas determinan los recorridos:

- Practicante: sesión, rango histórico, página de actividades, jornada actual (200 o 204) e historial paginado de jornadas.
- Tutor ESPE: sesión, contadores de pendientes, página de practicantes asignados e historial de uno de ellos, alternando entre los disponibles en esa página.
- Administrador de laboratorio: sesión, laboratorios accesibles y página de usuarios de uno de ellos.
- Administrador general: lo anterior más catálogo paginado de laboratorios y auditoría paginada del rango.

Los historiales de actividades del tutor se consultan en su primera página. No se prueban reportes, exportaciones, escrituras de negocio ni renderizado del navegador. Los datos vacíos producen respuestas válidas más baratas: revisa `skipped_queries`, carga datos representativos y registra su volumen antes de comparar resultados. No utilices una base vacía para afirmar que las consultas históricas escalan.

## 5. Prueba separada del límite por IP

Conserva los límites normales del Backend y espera a una ventana libre de tráfico de prueba:

```sh
k6 run --no-usage-report -e BASE_URL=https://SERVIDOR -e MODE=rate-limit carga.js
```

Envía hasta 350 consultas CSRF con un VU en máximo un minuto, sin cuentas ni intentos de login. Espera respuestas 204 al comienzo y posteriormente 429 con `Retry-After`. El umbral exige observar al menos un 429; si tu límite es distinto, cambia `RATE_LIMIT_ITERATIONS` (máximo 5000). Una ventana ya agotada hace fallar la comprobación inicial. Este escenario verifica el límite por IP de ese endpoint; no demuestra los límites por usuario/login ni la capacidad de la aplicación. También consume el presupuesto de esa IP durante la ventana y puede afectar a otros clientes que la compartan.

## 6. Resultados y lectura

Para guardar un resumen, crea `resultados/` y añade al comando `--summary-export=resultados/carga.json`. Ejemplo PowerShell:

```powershell
New-Item -ItemType Directory -Path resultados -Force | Out-Null
k6 run --no-usage-report -e BASE_URL=http://localhost:8080 -e PROFILE=smoke --summary-export=resultados/smoke.json carga.js
```

- `business_duration`: duración de las consultas, con p95 y p99. `login_duration` separa autenticación.
- `api_ok`, `journey_ok`, `checks`: validación de estado/estructura y recorridos correctos. Una respuesta 200 que contiene HTML en lugar del JSON esperado falla las comprobaciones.
- `http_req_failed`: errores HTTP/transporte. `rate_limited`: cantidad de 429; en capacidad debe ser cero y en la prueba del limitador debe ser mayor que cero.
- `http_reqs`, `iterations`, `vus`: tráfico y concurrencia realmente alcanzados; un VU no equivale a una solicitud por segundo.

Los umbrales se evalúan al finalizar; no son un corte automático ante saturación. Errores de configuración o autenticación sí abortan para evitar repetir credenciales inválidas. El uso de `--no-thresholds` elimina los criterios de aprobación. La duración de consulta no incluye el tiempo de espera humano, por lo que debe leerse junto a la tasa de errores y al tráfico alcanzado.

Ejecuta el generador en otro equipo/VM y observa también su CPU, RAM y red: si se satura, el resultado no mide únicamente al servidor. En el servidor observa CPU, memoria, disco, conexiones Oracle y colas/hilos de aplicación. Registra recursos, límites de contenedores, versión, datos, red y perfil utilizados. El script no configura monitorización ni genera afirmaciones de capacidad por sí solo.

Fuentes: [ciclo de vida de k6](https://grafana.com/docs/k6/latest/using-k6/test-lifecycle/), [cookies por VU](https://grafana.com/docs/k6/latest/using-k6/cookies/), [escenarios](https://grafana.com/docs/k6/latest/using-k6/scenarios/), [capacidad del generador](https://grafana.com/docs/k6/latest/testing-guides/running-large-tests/).

## Ejecución automatizada con Oracle — 27/11/2026

OracleHttpLoadIntegrationTest inicia un servidor exclusivo en loopback y puerto aleatorio, prepara tres cuentas ficticias y sesenta actividades, verifica sesión/CSRF/auditoría y ejecuta este mismo carga.js: smoke 1 VU y load hasta 3 VU durante cuatro minutos. Al finalizar elimina sus fixtures por ID y el archivo privado de credenciales. Las secuencias Oracle avanzan. Los límites altos y cookies HTTP no seguras solo corresponden a ese servidor local del test; la configuración habitual permanece.

Activar RUN_ORACLE_HTTP_TESTS=true al ejecutar la suite Gradle del backend; requiere Oracle configurado y k6 instalado. La guía pruebas/Ejecutar_Pruebas.html incluye las demás variables para flujos y concurrencia. Evidencias sanitizadas en documentacion/pruebas/evidencias/k6-smoke.json, k6-load.json e integracion-real.json. Último load: 194 solicitudes, p95 de negocio 26.60 ms, cero 429. No demuestra capacidad máxima ni volumen de producción.

La expiración se compara al mismo segundo, porque JWT usa NumericDate en segundos aunque la respuesta de login incluya fracciones. Se mantiene el control del vencimiento absoluto y de inactividad. En el JSON legado de k6, thresholds contiene false cuando el umbral no falló; integracion-real.json lo normaliza como passed=true. No publicar archivos temporales de cuentas ni logs privados.
