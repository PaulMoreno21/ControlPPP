import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    coverage: {
      reportsDirectory: '../documentacion/pruebas/evidencias/cobertura-angular',
    },
  },
});
