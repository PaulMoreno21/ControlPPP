// Contrato local reproducible a partir de las firmas Java; no inicia la aplicación.
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const java = path.join(
  root,
  "Backend/src/main/java/ec/edu/espe/practicas",
);
const out = path.join(root, "documentacion/api");
fs.mkdirSync(out, { recursive: true });
function split(s) {
  let depth = 0,
    quote = false,
    start = 0,
    result = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"' && s[i - 1] !== "\\") quote = !quote;
    if (!quote) {
      if ("(<{".includes(c)) depth++;
      if (")>}".includes(c)) depth--;
      if (c === "," && depth === 0) {
        result.push(s.slice(start, i).trim());
        start = i + 1;
      }
    }
  }
  result.push(s.slice(start).trim());
  return result.filter(Boolean);
}
function closing(s, start) {
  let d = 1,
    q = false;
  for (let i = start + 1; i < s.length; i++) {
    if (s[i] === '"' && s[i - 1] !== "\\") q = !q;
    if (!q) {
      if (s[i] === "(") d++;
      if (s[i] === ")" && !--d) return i;
    }
  }
  throw Error("Firma sin cierre");
}
const schemas = {};
for (const f of fs
  .readdirSync(path.join(java, "model"))
  .filter((f) => f.endsWith(".java"))) {
  const s = fs.readFileSync(path.join(java, "model", f), "utf8");
  const m = /public enum (\w+)\s*\{([^;}]*)/.exec(s);
  if (m)
    schemas[m[1]] = {
      type: "string",
      enum: m[2]
        .split(",")
        .map((x) => x.trim())
        .filter((x) => /^\w+$/.test(x)),
    };
}
function schema(t) {
  t = t
    .trim()
    .replace(/java\.util\.concurrent\./g, "")
    .replace("LoginResponse.AuthenticatedUser", "AuthenticatedUser");
  const g = /^(List|Set|PagedResponse|ResponseEntity|Callable)<(.+)>$/.exec(t);
  if (g) {
    if (g[1] === "List" || g[1] === "Set")
      return { type: "array", items: schema(g[2]) };
    if (g[1] === "PagedResponse")
      return {
        allOf: [
          { $ref: "#/components/schemas/PagedResponse" },
          {
            type: "object",
            properties: { content: { type: "array", items: schema(g[2]) } },
          },
        ],
      };
    return schema(g[2]);
  }
  if (t === "void" || t === "Void") return null;
  if (t === "byte[]") return { type: "string", format: "binary" };
  if (["String", "UUID"].includes(t)) return { type: "string" };
  if (["boolean", "Boolean"].includes(t)) return { type: "boolean" };
  if (["int", "Integer", "long", "Long"].includes(t))
    return {
      type: "integer",
      format: t.toLowerCase().includes("long") ? "int64" : "int32",
    };
  if (["BigDecimal", "double", "Double"].includes(t)) return { type: "number" };
  if (t === "LocalDate") return { type: "string", format: "date" };
  if (t === "Instant") return { type: "string", format: "date-time" };
  if (t === "LocalDateTime")
    return {
      type: "string",
      description:
        "Fecha y hora local del Sistema (America/Guayaquil), sin desplazamiento UTC.",
      pattern: "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?$",
    };
  if (t === "T") return {};
  return { $ref: `#/components/schemas/${t}` };
}
for (const f of fs
  .readdirSync(path.join(java, "dto"))
  .filter((f) => f.endsWith(".java"))) {
  const s = fs.readFileSync(path.join(java, "dto", f), "utf8");
  for (const m of s.matchAll(
    /(?:public\s+)?record\s+(\w+)(?:<[^>]+>)?\s*\(/g,
  )) {
    const start = m.index + m[0].length - 1;
    const fields = split(s.slice(start + 1, closing(s, start)));
    const properties = {},
      required = [];
    for (const field of fields) {
      const clean = field
        .replace(
          /@[\w.]+(?:\((?:[^()"']|"(?:\\.|[^"\\])*"|'[^']*'|\([^)]*\))*\))?/g,
          "",
        )
        .trim();
      const fm = /^(.+?)\s+(\w+)$/.exec(clean);
      if (!fm) throw Error(`Campo no reconocido ${f}: ${field}`);
      const [, type, name] = fm;
      const p = schema(type);
      properties[name] = p;
      // Los records de respuesta serializan sus propiedades aun cuando su valor sea nulo.
      const annotations = field.split(/\b(?:List|Set)\s*</)[0];
      if (
        /@NotNull|@NotBlank|@NotEmpty/.test(annotations) ||
        ["boolean", "int", "long"].includes(type)
      )
        required.push(name);
      if (/@NotBlank|@NotEmpty/.test(field) && p.type === "string")
        p.minLength = 1;
      const sz = /@Size\(([^)]*)\)/.exec(field);
      if (sz)
        for (const bound of ["min", "max"]) {
          const n = new RegExp(bound + "\\s*=\\s*(\\d+)").exec(sz[1]);
          if (n)
            p[
              (bound === "min" ? "min" : "max") +
                (p.type === "array" ? "Items" : "Length")
            ] = +n[1];
        }
      if (/@Email/.test(field)) p.format = "email";
      for (const [annotation, key] of [
        ["DecimalMin", "minimum"],
        ["DecimalMax", "maximum"],
        ["Min", "minimum"],
        ["Max", "maximum"],
      ]) {
        const n = new RegExp("@" + annotation + '\\(\\s*"?([0-9.]+)').exec(
          field,
        );
        if (n) p[key] = +n[1];
      }
      if (/@Positive\b/.test(field)) p.minimum = 1;
      if (
        !/@NotNull|@NotBlank|@NotEmpty/.test(annotations) &&
        !["boolean", "int", "long"].includes(type)
      )
        properties[name] = { anyOf: [p, { type: "null" }] };
    }
    schemas[m[1]] = {
      type: "object",
      properties,
      ...(required.length ? { required } : {}),
    };
  }
}
delete schemas.LoginResponse; // DTO interno con JWT; el controlador devuelve SessionResponse.
const examples = {
  LoginRequest: {
    email: "prueba@example.invalid",
    password: "Clave-ficticia-2026",
  },
  ActivityRequest: {
    date: "2026-11-27",
    description: "Preparar las pruebas de consulta de actividades.",
    durationHours: 2,
  },
  ActivityBatchRequest: {
    date: "2026-11-27",
    activities: [
      { description: "Análisis de requisitos", durationHours: 2 },
      { description: "Pruebas de formularios", durationHours: 4 },
    ],
  },
  ReviewRequest: {
    decision: "RECHAZADA",
    observation: "Incluye los resultados obtenidos en la actividad.",
  },
  HolidayRequest: { date: "2027-01-01", description: "Año Nuevo" },
  LaboratoryRequest: { name: "Laboratorio de pruebas" },
  AssignmentRequest: { traineeId: 3, tutorId: 6 },
  UserStatusRequest: { active: false },
  HolidayStatusRequest: { active: true },
  CreateManagedUserRequest: {
    nationalId: "PRUEBA001",
    firstName: "Ana",
    lastName: "Pérez",
    email: "ana@example.invalid",
    localAccount: true,
    password: "Clave-ficticia-2026",
    roles: ["PRACTICANTE"],
  },
};
for (const [name, example] of Object.entries(examples))
  if (schemas[name]) schemas[name].example = example;
for (const [name, object] of Object.entries(schemas))
  for (const [field, p] of Object.entries(object.properties || {})) {
    if (/^(password|currentPassword|newPassword)$/.test(field)) {
      p.writeOnly = true;
      p.description =
        "Contraseña normal enviada únicamente por HTTPS. No registrar ni persistir en el cliente.";
    }
    if (
      [
        "CreateManagedUserRequest",
        "UpdateManagedUserRequest",
        "UpdateGeneralAdministratorRequest",
      ].includes(name) &&
      field === "nationalId"
    ) {
      p.description = "Entre 1 y 10 letras ASCII o números; sin espacios.";
      p.maxLength = 10;
    }
    if (name === "CreateManagedUserRequest" && field === "roles")
      p.description =
        "Máximo cuatro roles. PRACTICANTE es exclusivo; los otros pueden combinarse dentro de permisos del administrador.";
    if (name === "CreateManagedUserRequest" && field === "password")
      p.description +=
        " Obligatoria para LOCAL: mínimo 12 caracteres y máximo 72 bytes UTF-8; para INSTITUTIONAL no enviar contraseña.";
    if (name === "ReviewRequest" && field === "observation")
      p.description =
        "Obligatoria y no vacía al RECHAZAR; motivo visible al practicante.";
  }
const paths = {};
const notes = {
  Authentication:
    "Sesión local mediante cookie HttpOnly. Consultar /csrf antes de escribir. No se devuelve el JWT al navegador. Cambio de contraseña cierra la sesión.",
  Activity:
    "PRACTICANTE: solo actividades propias. TUTOR_ESPE: solo practicantes asignados. Creación sin fechas futuras; no fines de semana ni feriados activos; máximo conjunto de 6 horas al día. Se permite editar borradores de otras fechas. Rechazo requiere observación.",
  Attendance:
    "PRACTICANTE: jornada propia, hora del servidor, cierre automático a las 6 horas dentro del mismo día.",
  AssignmentAdministration:
    "ADMIN_GENERAL o ADMIN_LABORATORIO en su laboratorio. Solo un tutor activo por practicante. Desvinculación conserva historial.",
  GeneralAdministrator:
    "Solo ADMIN_GENERAL. Desactivación conserva historial; se protege al último administrador y la propia cuenta según las reglas del servicio.",
  UserAdministration:
    "ADMIN_GENERAL o ADMIN_LABORATORIO dentro de su ámbito. PRACTICANTE es incompatible con otros roles. La cuenta LOCAL no obliga a elegir PRACTICANTE.",
  HolidayAdministration:
    "Solo ADMIN_GENERAL. Feriados persistidos en Oracle; edición y eliminación requieren CSRF.",
  HolidaySynchronization:
    "Solo ADMIN_GENERAL. Consulta el estado de sincronización anual; este GET no fuerza una nueva importación.",
  LaboratoryAdministration:
    "Administración: ADMIN_GENERAL. /accessible devuelve los laboratorios permitidos al usuario autenticado.",
  Audit:
    "Solo ADMIN_GENERAL. Consulta paginada obligatoriamente acotada por fechas.",
  ActivityReport:
    "Solo PRACTICANTE propietario. Exporta únicamente actividades aceptadas por tutor ESPE. Procesamiento asíncrono con respuesta HTTP directa; no crea un trabajo consultable. Rango máximo de diferencia 366 días y máximo 10000 actividades.",
  PracticeReport:
    "Consulta asíncrona. ADMIN_GENERAL: ámbito general; ADMIN_LABORATORIO: laboratorio asignado; TUTOR_ESPE: practicantes asignados; PRACTICANTE: datos propios.",
};
for (const f of fs
  .readdirSync(path.join(java, "controller"))
  .filter((f) => f.endsWith("Controller.java"))) {
  const s = fs.readFileSync(path.join(java, "controller", f), "utf8");
  const classIndex = s.indexOf("public class");
  const base =
    /@RequestMapping\("([^"]+)"\)/.exec(s.slice(0, classIndex))?.[1] || "";
  const tag = f.replace("Controller.java", "");
  for (const m of s.matchAll(
    /@(Get|Post|Put|Patch|Delete)Mapping(?:\(([^\n]*)\))?\s*/g,
  )) {
    const signature = s.slice(m.index + m[0].length);
    const method = /public\s+([\w.<>\[\]]+)\s+(\w+)\s*\(/.exec(signature);
    if (!method) throw Error(f);
    const start = m.index + m[0].length + method.index + method[0].length - 1;
    const params = split(s.slice(start + 1, closing(s, start)));
    const suffixes = [...(m[2] || "").matchAll(/"([^"]*)"/g)].map((x) => x[1]);
    if (!suffixes.length) suffixes.push("");
    for (const suffix of suffixes) {
      const route = base + suffix;
      const verb = m[1].toLowerCase();
      const parameters = [];
      let body;
      for (const p of params) {
        const clean = p
          .replace(
            /@[\w.]+(?:\((?:[^()"']|"(?:\\.|[^"\\])*"|\([^)]*\))*\))?/g,
            "",
          )
          .trim();
        const fm = /^(.+?)\s+(\w+)$/.exec(clean);
        if (!fm) throw Error(p);
        const [, type, name] = fm;
        if (/@RequestBody/.test(p)) {
          body = {
            required: true,
            content: { "application/json": { schema: schema(type) } },
          };
          continue;
        }
        if (!/@(?:[\w.]*\.)?(PathVariable|RequestParam)/.test(p)) continue;
        const loc = p.includes("PathVariable") ? "path" : "query";
        const def = /defaultValue\s*=\s*"([^"]+)"/.exec(p)?.[1];
        const ps = schema(type);
        if (def !== undefined) ps.default = ps.type === "integer" ? +def : def;
        parameters.push({
          name,
          in: loc,
          required:
            loc === "path" ||
            (!p.includes("required = false") && def === undefined),
          schema: ps,
          ...(["from", "to"].includes(name)
            ? { example: name === "from" ? "2026-10-05" : "2026-11-27" }
            : {}),
        });
      }
      const status = /@ResponseStatus\(HttpStatus\.(\w+)\)/.exec(
        signature.slice(0, method.index),
      )?.[1];
      const code =
        status === "CREATED" ? "201" : status === "NO_CONTENT" ? "204" : "200";
      const response = schema(method[1]);
      const responses = {
        [code]: {
          description:
            code === "204"
              ? "Operación completada sin cuerpo."
              : "Operación completada.",
          ...(response
            ? { content: { "application/json": { schema: response } } }
            : {}),
        },
        400: { $ref: "#/components/responses/BadRequest" },
        401: { $ref: "#/components/responses/Unauthorized" },
        403: { $ref: "#/components/responses/Forbidden" },
        422: { $ref: "#/components/responses/BusinessRule" },
        429: { $ref: "#/components/responses/RateLimit" },
        500: { $ref: "#/components/responses/InternalError" },
      };
      if (route.includes("{"))
        responses["404"] = { $ref: "#/components/responses/NotFound" };
      if (["post", "put", "patch"].includes(verb))
        responses["409"] = { $ref: "#/components/responses/Conflict" };
      const operation = {
        tags: [tag],
        operationId:
          tag +
          "_" +
          method[2] +
          (suffixes.length > 1 ? (suffix || "root").replace(/\W/g, "_") : ""),
        summary: method[2],
        description: notes[tag],
        parameters,
        responses,
        "x-source": `Backend/src/main/java/ec/edu/espe/practicas/controller/${f}`,
      };
      if (body) {
        operation.requestBody = body;
        const model = body.content["application/json"].schema.$ref
          ?.split("/")
          .at(-1);
        if (examples[model])
          body.content["application/json"].example = examples[model];
      }
      const publicRoute = [
        "/api/v1/auth/login",
        "/api/v1/auth/csrf",
        "/api/v1/auth/logout",
      ].includes(route);
      operation.security =
        verb === "get"
          ? publicRoute
            ? []
            : [{ SessionCookie: [] }]
          : [
              publicRoute
                ? { CsrfHeader: [] }
                : { SessionCookie: [], CsrfHeader: [] },
            ];
      if (route.includes("bitacora")) {
        operation.responses["200"].content = {};
        for (const media of [
          "text/csv",
          "application/pdf",
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ])
          operation.responses["200"].content[media] = {
            schema: { type: "string", format: "binary" },
          };
        operation.responses["200"].headers = {
          "Content-Disposition": {
            schema: { type: "string" },
            description: 'attachment; filename="bitacora_..."',
          },
        };
        const format = parameters.find((p) => p.name === "format");
        if (format)
          format.description =
            "csv, pdf, xlsx o docx; no distingue mayúsculas.";
        if (route.endsWith('.csv')) {
          operation.responses['200'].content = {'text/csv': {schema: {type: 'string', format: 'binary'}}};
        }
      }
      if (
        tag === "ActivityReport" ||
        (tag === "PracticeReport" && method[2] === "report")
      )
        responses["503"] = { $ref: "#/components/responses/Unavailable" };
      if (route === "/api/v1/attendance/today")
        responses["204"] = {
          description: "No existe jornada para el día actual.",
        };
      paths[route] ??= {};
      paths[route][verb] = operation;
    }
  }
}
schemas.ProblemDetail = {
  type: "object",
  properties: {
    type: { type: "string" },
    title: { type: "string" },
    status: { type: "integer" },
    detail: { type: "string" },
    instance: { type: "string" },
    timestamp: { type: "string", format: "date-time" },
  },
};
const responses = {};
for (const [name, status, description] of [
  ["BadRequest", 400, "Entrada no válida."],
  ["Unauthorized", 401, "Sesión ausente, vencida o credenciales incorrectas."],
  ["Forbidden", 403, "Sin permiso o CSRF ausente/no válido."],
  ["NotFound", 404, "Recurso no encontrado."],
  ["Conflict", 409, "Conflicto de integridad de datos."],
  ["BusinessRule", 422, "Regla de negocio incumplida."],
  ["RateLimit", 429, "Demasiadas solicitudes; respetar Retry-After."],
  ["InternalError", 500, "No se pudo completar la acción."],
  ["Unavailable", 503, "Procesamiento ocupado o tiempo de consulta agotado."],
]) {
  responses[name] = {
    description,
    ...([401, 403, 429].includes(status)
      ? {}
      : {
          content: {
            "application/problem+json": {
              schema: { $ref: "#/components/schemas/ProblemDetail" },
              example: {
                type: "about:blank",
                title: description,
                status,
                detail: description,
                instance: "/api/v1/activities",
              },
            },
          },
        }),
  };
  if (status === 429)
    responses[name].headers = {
      "Retry-After": {
        description: "Segundos antes de reintentar.",
        schema: { type: "integer" },
      },
    };
}
paths["/actuator/health"] = {
  get: {
    tags: ["Health"],
    operationId: "health",
    summary: "Estado de disponibilidad",
    security: [],
    responses: {
      200: {
        description: "Servicio disponible.",
        content: {
          "application/json": {
            schema: {
              type: "object",
              properties: { status: { type: "string" } },
            },
            example: { status: "UP" },
          },
        },
      },
      503: { description: "Servicio no disponible." },
    },
  },
};
const spec = {
  openapi: "3.1.0",
  info: {
    title: "Control PPP — API",
    version: "1.0.0",
    description:
      "Contrato del proyecto Control_PPP. Fechas de API: yyyy-MM-dd; la interfaz muestra dd/MM/yyyy. Antes de POST/PUT/PATCH/DELETE: GET /api/v1/auth/csrf, conservar cookies y enviar X-XSRF-TOKEN con el valor vigente de XSRF-TOKEN (renovado al iniciar/cerrar sesión). Sesión PPP_SESSION HttpOnly; no usar Bearer. La API no expone autorregistro ni envío de correo. Los errores de filtros de seguridad pueden no tener cuerpo ProblemDetail. Límites por defecto: 300 solicitudes/IP, 120/usuario y 10 intentos de login/IP cada 60 segundos, configurables. El contrato no implica pruebas HTTP reales ni aprobación de usuario.",
  },
  servers: [
    {
      url: "/",
      description: "Mismo origen que el frontend (Nginx HTTPS o proxy Angular)",
    },
  ],
  tags: [
    ...new Set(
      Object.values(paths).flatMap((x) =>
        Object.values(x).flatMap((o) => o.tags),
      ),
    ),
  ].map((name) => ({ name })),
  paths,
  components: {
    securitySchemes: {
      SessionCookie: {
        type: "apiKey",
        in: "cookie",
        name: "PPP_SESSION",
        description:
          "La establece login; el navegador la envía automáticamente. HttpOnly.",
      },
      CsrfHeader: {
        type: "apiKey",
        in: "header",
        name: "X-XSRF-TOKEN",
        description:
          "Valor de la cookie XSRF-TOKEN emitida por GET /auth/csrf.",
      },
    },
    schemas,
    responses,
  },
};
fs.writeFileSync(
  path.join(out, "openapi.json"),
  JSON.stringify(spec, null, 2) + "\n",
);
console.log(
  `${Object.values(paths).reduce((n, p) => n + Object.keys(p).length, 0)} operaciones; ${Object.keys(schemas).length} esquemas.`,
);
