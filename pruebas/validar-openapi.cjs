const fs = require("node:fs");
const path = require("node:path");
const parser = require("../Frontend/node_modules/@apidevtools/swagger-parser");
const YAML = require("../Frontend/node_modules/yaml");
const Ajv = require("../Frontend/node_modules/ajv/dist/2020").default;
const addFormats = require("../Frontend/node_modules/ajv-formats");
const root = path.resolve(__dirname, "..");
(async () => {
  const filename = path.join(root, "documentacion/api/openapi.json");
  const contract = JSON.parse(fs.readFileSync(filename, "utf8"));
  await parser.validate(JSON.parse(JSON.stringify(contract)));
  const ajv = new Ajv({ strict: false, allErrors: true });
  addFormats(ajv);
  let examples = 0;
  for (const [name, model] of Object.entries(contract.components.schemas))
    if (model.example) {
      const validate = ajv.compile({
        $ref: "#/components/schemas/" + name,
        components: { schemas: contract.components.schemas },
      });
      if (!validate(model.example))
        throw Error(
          "Ejemplo no válido " + name + ": " + JSON.stringify(validate.errors),
        );
      examples++;
    }
  const ids = new Set();
  let operations = 0;
  for (const [route, methods] of Object.entries(contract.paths))
    for (const [verb, op] of Object.entries(methods)) {
      if (ids.has(op.operationId))
        throw Error("operationId repetido: " + op.operationId);
      ids.add(op.operationId);
      operations++;
      for (const placeholder of route.matchAll(/\{([^}]+)\}/g))
        if (
          !op.parameters?.some(
            (p) => p.in === "path" && p.name === placeholder[1] && p.required,
          )
        )
          throw Error("Parámetro de ruta ausente: " + route);
      if (
        ["post", "put", "patch", "delete"].includes(verb) &&
        !op.security.some((x) => "CsrfHeader" in x)
      )
        throw Error("Falta CSRF: " + route);
    }
  const yaml = YAML.stringify(contract);
  if (JSON.stringify(YAML.parse(yaml)) !== JSON.stringify(contract))
    throw Error("YAML no coincide");
  fs.writeFileSync(path.join(root, "documentacion/api/openapi.yaml"), yaml);
  fs.mkdirSync(path.join(root, "documentacion/pruebas/evidencias"), {
    recursive: true,
  });
  fs.writeFileSync(
    path.join(root, "documentacion/pruebas/evidencias/openapi-validacion.json"),
    JSON.stringify(
      {
        date: new Date().toISOString(),
        status: "APROBADO",
        operations,
        schemas: Object.keys(contract.components.schemas).length,
        examples,
        checks: [
          "Swagger Parser: estructura y referencias OpenAPI 3.1",
          "operationId únicos",
          "Parámetros de ruta obligatorios",
          "CSRF en todas las escrituras",
          "Equivalencia JSON/YAML",
          `${examples} ejemplos de cuerpos validados con JSON Schema 2020-12`,
        ],
        scope: "Validación estática. No demuestra respuestas reales HTTP.",
      },
      null,
      2,
    ),
  );
  console.log(
    `OpenAPI válido: ${operations} operaciones; YAML y JSON equivalentes.`,
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
