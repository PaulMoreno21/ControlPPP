const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const dir = path.join(root, "documentacion/api");
const api = JSON.parse(fs.readFileSync(path.join(dir, "openapi.json"), "utf8"));
const escape = (x) =>
  String(x ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
let html =
  '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>API Control PPP</title><style>body{font:18px/1.6 system-ui;max-width:1100px;margin:auto;padding:24px;color:#202b22}h1,h2,h3{color:#3c7e40}code,pre{font:15px/1.5 monospace}pre{white-space:pre-wrap;background:#f1f2f1;padding:16px;overflow-wrap:anywhere}table{border-collapse:collapse;width:100%;font-size:16px}th,td{border:1px solid #aaa;padding:10px;text-align:left}th{background:#3c7e40;color:white}details{border:1px solid #ddd;padding:14px;margin:14px 0}summary{cursor:pointer;font-weight:bold}a{color:#3c7e40}</style><h1>Especificación de la API Control PPP</h1>';
html +=
  "<p>Distribución Control_PPP. Versión " +
  escape(api.info.version) +
  '. Documento autónomo, sin conexión a servicios externos. Importar <a href="openapi.yaml">openapi.yaml</a> o <a href="openapi.json">openapi.json</a> en Swagger Editor o Postman para explorar el contrato. No se instala Swagger en producción.</p><h2>Acceso y convenciones</h2><p>' +
  escape(api.info.description) +
  "</p><p>El contrato de errores del controlador utiliza application/problem+json. Los filtros de seguridad pueden devolver cuerpos diferentes o vacíos. La paginación comienza en 0; tamaño predeterminado: 15. El servidor controla el ámbito aunque se modifiquen parámetros en el navegador.</p>";
html +=
  "<h2>Ejemplo de sesión</h2><p>Desde el navegador de la aplicación, primero obtiene CSRF y después inicia sesión. Ejemplo para consola de desarrollo en el mismo origen, con una cuenta de pruebas creada previamente:</p><pre>" +
  escape(`await fetch('/api/v1/auth/csrf', { credentials: 'same-origin' });
const csrf = () => decodeURIComponent(document.cookie.split('; ').find(c => c.startsWith('XSRF-TOKEN='))?.slice(11) ?? '');
const result = await fetch('/api/v1/auth/login', {
  method: 'POST', credentials: 'same-origin',
  headers: { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': csrf() },
  body: JSON.stringify({ email: 'prueba@example.invalid', password: '<contraseña de la cuenta de pruebas>' })
});
// El login rota CSRF: volver a leer la cookie antes de la siguiente escritura.
// No guardar el JWT ni la contraseña en localStorage.`) +
  "</pre><p>Este ejemplo no crea una cuenta predeterminada ni contiene credenciales válidas. HttpOnly impide leer PPP_SESSION desde JavaScript.</p>";
for (const tag of api.tags) {
  html += "<h2>" + escape(tag.name) + "</h2>";
  for (const [route, verbs] of Object.entries(api.paths))
    for (const [verb, op] of Object.entries(verbs))
      if (op.tags.includes(tag.name)) {
        html +=
          "<details><summary>" +
          verb.toUpperCase() +
          " " +
          escape(route) +
          "</summary><p>" +
          escape(op.description) +
          "</p><p>Identificador: <code>" +
          escape(op.operationId) +
          "</code></p>";
        if (op.parameters?.length) {
          html +=
            "<table><tr><th>Parámetro</th><th>Ubicación</th><th>Obligatorio</th><th>Tipo y restricciones</th></tr>";
          for (const p of op.parameters)
            html +=
              "<tr><td>" +
              escape(p.name) +
              "</td><td>" +
              p.in +
              "</td><td>" +
              p.required +
              "</td><td><code>" +
              escape(JSON.stringify(p.schema)) +
              "</code></td></tr>";
          html += "</table>";
        }
        if (op.requestBody)
          html +=
            "<h3>Cuerpo JSON</h3><pre>" +
            escape(
              JSON.stringify(
                op.requestBody.content["application/json"].schema,
                null,
                2,
              ),
            ) +
            "</pre>";
        html +=
          "<h3>Respuestas</h3><pre>" +
          escape(JSON.stringify(op.responses, null, 2)) +
          "</pre><p>Fuente: " +
          escape(op["x-source"]) +
          "</p></details>";
      }
}
html += "<h2>Modelos de datos</h2>";
for (const [name, schema] of Object.entries(api.components.schemas))
  html +=
    '<details id="' +
    escape(name) +
    '"><summary>' +
    escape(name) +
    "</summary><pre>" +
    escape(JSON.stringify(schema, null, 2)) +
    "</pre></details>";
html +=
  '<h2>Alcance de validación</h2><p>El contrato se extrajo de las firmas actuales de controladores y records DTO; el generador y el validador están en pruebas/. No equivale a una comprobación HTTP de todos los endpoints. Las reglas adicionales del servicio se documentan en cada grupo y se contrastan mediante las pruebas del backend. No se documenta el DTO interno LoginResponse como respuesta pública.</p><p>Referencias de formato: <a href="https://spec.openapis.org/oas/v3.1.0.html">OpenAPI 3.1</a>, <a href="https://angular.dev/guide/testing">Pruebas Angular</a>, <a href="https://angular.dev/guide/http/testing">Pruebas HTTP Angular</a>.</p></html>';
fs.writeFileSync(path.join(dir, "API_Control_PPP.html"), html);
