// ADR 0033: contrato de la migración de cláusulas sustituidas (sin PostgreSQL; la subida y bajada
// reales sobre seguria_test se ejecutan con `npm run db:test:migrate` y `db:test:migrate:undo`).
const migration = require('../../src/database/migrations/20261216000001-extracted-clauses-superseded');

function fakeQueryInterface({ blocking = false } = {}) {
  const statements = [];
  const sequelize = {
    transaction: async (fn) => fn('tx'),
    query: async (sql) => {
      statements.push(sql.replace(/\s+/g, ' ').trim());
      return /SELECT 1 FROM extracted_clauses/.test(sql) ? [blocking ? [{ '?column?': 1 }] : []] : [[]];
    },
  };
  return { queryInterface: { sequelize }, statements };
}

test('up agrega la columna, la restricción y el índice parcial de vigencia', async () => {
  const { queryInterface, statements } = fakeQueryInterface();
  await migration.up(queryInterface);
  expect(statements.join('\n')).toMatch(/ADD COLUMN superseded_at TIMESTAMPTZ/);
  expect(statements.join('\n')).toMatch(/superseded_at IS NULL OR confirmed_at IS NOT NULL/);
  expect(statements.join('\n')).toMatch(/CREATE INDEX extracted_clauses_active_idx .* WHERE superseded_at IS NULL/);
});

test('down revierte sin pérdida cuando no hay histórico ni reanálisis pendiente', async () => {
  const { queryInterface, statements } = fakeQueryInterface();
  await migration.down(queryInterface);
  expect(statements.at(-1)).toBe('ALTER TABLE extracted_clauses DROP COLUMN superseded_at');
  expect(statements.join('\n')).not.toMatch(/DELETE/);
});

test('down se detiene sin modificar nada si existe histórico o un reanálisis pendiente', async () => {
  const { queryInterface, statements } = fakeQueryInterface({ blocking: true });
  await expect(migration.down(queryInterface)).rejects.toThrow(/No se puede revertir/);
  expect(statements).toHaveLength(1);
});
