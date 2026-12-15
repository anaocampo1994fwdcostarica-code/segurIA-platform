// El SQL de contenido sintético para la demo es válido contra el esquema real (se revierte).
const { sequelize } = require('../../src/database/models');
const { render, statements } = require('../../scripts/demo-supabase/generar-sql-contenido');

afterAll(() => sequelize.close());

test('se ejecuta dos veces sin duplicar y no deja rastro tras revertir', async () => {
  const list = await statements();
  const rollback = new Error('revertir');
  await expect(
    sequelize.transaction(async (transaction) => {
      for (const sql of [...list, ...list]) await sequelize.query(sql, { transaction });
      throw rollback;
    }),
  ).rejects.toBe(rollback);
  const script = await render();
  expect(script).toContain('SET LOCAL search_path = seguria;');
  expect(script).toContain('SIN VALIDEZ JURÍDICA');
  expect(script).not.toMatch(/:[a-z]+\b(?=[,)])/);
});
