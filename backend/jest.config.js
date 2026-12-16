// Jest del backend: dos proyectos separados (ADR 0016).
//   unit        → sin PostgreSQL ni archivos privados; configuración sintética.
//   integration → seguria_test real; SIEMPRE en serie (--runInBand en los scripts).
// No se usa forceExit: si queda una conexión abierta, Jest debe mostrarlo.
const { availableParallelism } = require('node:os');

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
  // Con cobertura y --detectOpenHandles una solicitud HTTP o la limpieza de la base pueden superar los 5 s
  // predeterminados sin que haya un defecto (medido en varias corridas: cada vez fallaba otra prueba). 30 s sigue
  // detectando cuelgues reales. Es una opción GLOBAL de Jest: dentro de un proyecto no se aplica. No cambia
  // ninguna aserción ni umbral de cobertura.
  testTimeout: 30_000,
  // Tope de procesos: con un proceso por núcleo, un equipo de 12 hilos y 8 GB pagina a disco y
  // agota tiempos (medido: 78 s con 11 procesos frente a 48 s con 4). Los tiempos límite no cambian.
  maxWorkers: Math.max(1, Math.min(4, availableParallelism() - 1)),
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
