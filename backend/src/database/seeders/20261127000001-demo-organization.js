// Aseguradora SINTÉTICA para desarrollo y demostraciones. No representa a ninguna aseguradora real.
// Reversible: down elimina únicamente la fila que inserta up (por su id fijo).

const { checkLocalCliTarget } = require('../../config/environment-guard');

const DEMO_ORGANIZATION_ID = 'a0000000-0000-4000-8000-000000000001';

// ADR 0020: los seeders nunca se ejecutan contra un host remoto ni con APP_ENV=demo.
function assertLocalTarget() {
  const problems = checkLocalCliTarget({ appEnv: process.env.APP_ENV, host: process.env.DB_HOST });
  if (problems.length > 0) throw new Error(`Seeder de demostración rechazado: ${problems.join('; ')}`);
}

module.exports = {
  async up(queryInterface) {
    assertLocalTarget();
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Seeder de demostración: prohibido en producción.');
    }
    await queryInterface.bulkInsert('organizations', [
      {
        id: DEMO_ORGANIZATION_ID,
        name: 'Aseguradora Demo S.A.',
        legal_id: 'DEMO-0001',
        is_active: true,
        created_at: new Date(),
        updated_at: new Date(),
      },
    ]);
  },

  async down(queryInterface) {
    assertLocalTarget();
    await queryInterface.bulkDelete('organizations', { id: DEMO_ORGANIZATION_ID });
  },
};
