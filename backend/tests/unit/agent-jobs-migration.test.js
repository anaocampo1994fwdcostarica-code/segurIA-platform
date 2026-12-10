// Contrato de la migración de agent_jobs y agent_results (ADR 0034), sin PostgreSQL. La subida y
// bajada reales sobre seguria_test se ejecutan con `npm run db:test:migrate` y `db:test:migrate:undo`.
const migration = require('../../src/database/migrations/20261217000001-create-agent-jobs-and-results');

function run(method) {
  const statements = [];
  const sequelize = {
    transaction: async (fn) => fn('tx'),
    query: async (sql, options) => {
      statements.push({ sql: sql.replace(/\s+/g, ' ').trim(), options });
      return [[]];
    },
  };
  return migration[method]({ sequelize }).then(() => statements);
}

test('up crea las dos tablas en una transacción, con las restricciones del diseño', async () => {
  const statements = await run('up');
  const sql = statements.map((s) => s.sql).join('\n');
  expect(statements.every((s) => s.options.transaction === 'tx')).toBe(true);
  expect(sql).toMatch(/CREATE TABLE agent_jobs/);
  expect(sql).toMatch(/CREATE TABLE agent_results/);
  // Idempotencia, estados cerrados y lista cerrada de motivos de omisión.
  expect(sql).toMatch(/UNIQUE \(user_id, agent, idempotency_key\)/);
  expect(sql).toMatch(/status IN \('queued','running','succeeded','skipped','failed'\)/);
  expect(sql).toMatch(/skip_reason IN \('CONSENT_REQUIRED'.*'RESULT_CURRENT','AI_DISABLED'\)/);
  expect(sql).toMatch(/trigger_mode IN \('automatic','explicit'\)/);
  expect(sql).toMatch(/attempts >= 0 AND attempts <= max_attempts/);
  expect(sql).toMatch(/status <> 'running' OR lease_expires_at IS NOT NULL/);
  // seguro_chat es conversacional: no usa agent_jobs.
  expect(sql).not.toMatch(/agent IN \([^)]*seguro_chat/);
  expect(sql).toMatch(
    /CREATE INDEX agent_jobs_pending_idx ON agent_jobs \(created_at\) WHERE status IN \('queued','running'\)/,
  );
});

test('un solo resultado vigente por sujeto, también en finanzas (sujeto sin id)', async () => {
  const sql = (await run('up')).map((s) => s.sql).join('\n');
  expect(sql).toMatch(/CREATE UNIQUE INDEX agent_results_current_uk ON agent_results/);
  expect(sql).toMatch(/COALESCE\(subject_id, '0{8}-0{4}-0{4}-0{4}-0{12}'::uuid\)/);
  expect(sql).toMatch(/WHERE superseded_at IS NULL/);
  // El contenido y las citas no se duplican: el resultado apunta a la interacción y cae con ella.
  expect(sql).toMatch(/interaction_id UUID NOT NULL REFERENCES ai_interactions\(id\) ON DELETE CASCADE/);
  expect(sql).not.toMatch(/content_encrypted|result_encrypted/);
});

test('rechaza escrituras tras la baja de cuenta (RF-17) en ambas tablas', async () => {
  const sql = (await run('up')).map((s) => s.sql);
  for (const table of ['agent_jobs', 'agent_results'])
    expect(
      sql.some(
        (s) =>
          s.includes(`CREATE TRIGGER ${table}_open_account BEFORE INSERT ON ${table}`) &&
          s.includes("reject_closed_account('user_id')"),
      ),
    ).toBe(true);
});

test('down es reversible: elimina solo sus tablas, resultados antes que trabajos', async () => {
  const statements = (await run('down')).map((s) => s.sql);
  expect(statements).toEqual(['DROP TABLE IF EXISTS agent_results', 'DROP TABLE IF EXISTS agent_jobs']);
});
