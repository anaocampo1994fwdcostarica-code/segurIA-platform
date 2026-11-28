// Jest del backend: dos proyectos separados (ADR 0016).
//   unit        → sin PostgreSQL ni archivos privados; configuración sintética.
//   integration → seguria_test real; SIEMPRE en serie (--runInBand en los scripts).
// No se usa forceExit: si queda una conexión abierta, Jest debe mostrarlo.

const common = {
  testEnvironment: 'node',
  transform: {}, // CommonJS nativo: no se necesita Babel en el backend
  clearMocks: true,
  restoreMocks: true,

  // Cobertura: TODO src/ cuenta, aunque un archivo no tenga pruebas (aparece con 0 %).
  collectCoverageFrom: ['src/**/*.js'],
  coveragePathIgnorePatterns: [
    '/node_modules/',
    // Se ejecutan en un proceso hijo (servidor o sequelize-cli) que Jest no instrumenta;
    // su comportamiento se prueba igualmente (ver ADR 0016, "Exclusiones de cobertura").
    '<rootDir>/src/index.js',
    '<rootDir>/src/config/database.js',
    '<rootDir>/src/config/database.test.js',
    '<rootDir>/src/database/migrations/',
    '<rootDir>/src/database/seeders/',
  ],
};

module.exports = {
  projects: [
    {
      ...common,
      displayName: 'unit',
      testMatch: ['<rootDir>/tests/unit/**/*.test.js'],
      setupFiles: ['<rootDir>/tests/setup/unit-env.js'],
    },
    {
      ...common,
      displayName: 'integration',
      testMatch: ['<rootDir>/tests/integration/**/*.test.js'],
      setupFiles: ['<rootDir>/tests/setup/integration-env.js'],
      globalSetup: '<rootDir>/tests/setup/integration-global-setup.js',
    },
  ],

  coverageReporters: ['text', 'text-summary', 'lcov'],
  coverageThreshold: {
    global: { lines: 80, statements: 80, functions: 80, branches: 75 },
    // Componentes críticos: umbral propio que la cobertura global no puede ocultar.
    './src/middlewares/': { lines: 95, statements: 95, functions: 100, branches: 90 },
    './src/shared/errors/': { lines: 95, statements: 95, functions: 100, branches: 90 },
    './src/config/env.js': { lines: 95, statements: 95, functions: 100, branches: 90 },
    './src/config/environment-guard.js': { lines: 95, statements: 95, functions: 100, branches: 90 },
    './src/config/env-files.js': { lines: 95, statements: 95, functions: 100, branches: 90 },
    './src/database/readiness.js': { lines: 95, statements: 95, functions: 100, branches: 90 },
  },
};
