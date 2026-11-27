// Aseguradora SINTÉTICA para desarrollo y demostraciones. No representa a ninguna aseguradora real.
// Reversible: down elimina únicamente la fila que inserta up (por su id fijo).

const DEMO_ORGANIZATION_ID = 'a0000000-0000-4000-8000-000000000001';

module.exports = {
  async up(queryInterface) {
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
    await queryInterface.bulkDelete('organizations', { id: DEMO_ORGANIZATION_ID });
  },
};
