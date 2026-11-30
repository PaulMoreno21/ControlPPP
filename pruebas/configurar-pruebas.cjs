const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const file = path.join(root, "Frontend/angular.json");
const config = JSON.parse(fs.readFileSync(file, "utf8"));
config.projects["control-ppp"].architect.test = {
  builder: "@angular/build:unit-test",
  options: {
    tsConfig: "tsconfig.spec.json",
    runner: "vitest",
    runnerConfig: "vitest.config.mts",
    watch: false,
    reporters: [
      "default",
      [
        "junit",
        { outputFile: "../documentacion/pruebas/evidencias/angular-junit.xml" },
      ],
      [
        "json",
        {
          outputFile:
            "../documentacion/pruebas/evidencias/angular-resultados.json",
        },
      ],
    ],
    coverage: true,
    coverageReporters: ["text", "html", "json-summary", "lcov"],
  },
};
fs.writeFileSync(file, JSON.stringify(config, null, 2) + "\n");
const pf = path.join(root, "Frontend/package.json");
const pkg = JSON.parse(fs.readFileSync(pf, "utf8"));
Object.assign(pkg.scripts, {
  test: "ng test",
  "test:watch": "ng test --watch --coverage=false",
  "api:validate": "node ../pruebas/validar-openapi.cjs",
});
fs.writeFileSync(pf, JSON.stringify(pkg, null, 2) + "\n");
