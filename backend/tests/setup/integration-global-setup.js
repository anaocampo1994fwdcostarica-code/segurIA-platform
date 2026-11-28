// Preparación ÚNICA antes de las pruebas de integración (ADR 0016):
// deja seguria_test en el estado base conocido: todas las migraciones aplicadas y el
// seeder de demostración ejecutado. Cada archivo de pruebas que altere ese estado debe
// restaurarlo al terminar. Las barreras de identidad las aplica database.test.js.
const { runTestDbCliOrThrow } = require('../support/test-db-cli');

module.exports = async function integrationGlobalSetup(globalConfig) {
  // Los archivos de integración comparten seguria_test: nunca en paralelo.
  if (globalConfig.maxWorkers > 1) {
    throw new Error(
      'Las pruebas de integración deben ejecutarse en serie: use npm run test:integration (--runInBand).',
    );
  }
  runTestDbCliOrThrow(['db:migrate']);
  runTestDbCliOrThrow(['db:seed:all']);
};
