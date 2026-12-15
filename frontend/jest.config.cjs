const { availableParallelism } = require("node:os");

module.exports = {
  // Sin tope, un equipo de 12 hilos y 8 GB abre 11 procesos, pagina y vencen los tiempos de
  // espera. Mismo tope que backend/jest.config.js; los tiempos límite no cambian.
  maxWorkers: Math.max(1, Math.min(4, availableParallelism() - 1)),
  testEnvironment: "jsdom",
  transform: { "^.+\\.[tj]sx?$": "babel-jest" },
  setupFilesAfterEnv: ["<rootDir>/tests/setup.ts"],
  moduleFileExtensions: ["ts", "tsx", "js", "jsx"],
  moduleNameMapper: {
    "\\.(png|jpe?g|webp|ico)$": "<rootDir>/tests/mocks/fileMock.js",
    "\\.css$": "<rootDir>/tests/mocks/fileMock.js",
  },
  testMatch: ["<rootDir>/tests/**/*.test.ts?(x)"],
  collectCoverageFrom: ["src/**/*.{ts,tsx}", "!src/vite-env.d.ts"],
  coverageThreshold: {
    global: { statements: 80, branches: 80, functions: 80, lines: 80 },
  },
};
