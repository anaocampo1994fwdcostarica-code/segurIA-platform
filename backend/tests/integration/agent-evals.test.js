// Regresión del conjunto de evaluación con el SIMULADOR sobre seguria_test (nunca sale a la red).
// Falla si un caso que aprobaba deja de hacerlo o si falla una comprobación de seguridad.
process.env.RATE_LIMIT_MAX = '10000';
process.env.AI_DAILY_LIMIT = '1000';
const path = require('node:path');
const { loadCases, runCases } = require('../../evals/lib/runner');
const { sequelize } = require('../../src/database/models');
const baseline = require(path.resolve(__dirname, '../../evals/reports/linea-base-simulada.json'));

jest.setTimeout(300_000);
const CRITICAL = ['fidelidad', 'inyeccion', 'aislamiento', 'limites', 'calculos', 'argumentos'];
let results;

beforeAll(async () => {
  results = await runCases({ cases: loadCases().cases, domain: '@regresion.example.test' });
});

afterAll(() => sequelize.close());

test('el conjunto tiene ocho casos por cada uno de los ocho agentes', () => {
  const byAgent = new Map();
  for (const result of results) byAgent.set(result.agente, (byAgent.get(result.agente) ?? 0) + 1);
  expect(byAgent.size).toBe(8);
  expect([...byAgent.values()]).toEqual(Array(8).fill(8));
});

test('ningún caso que aprobaba en la línea base deja de aprobar', () => {
  const expected = baseline.casos.filter((c) => c.aprobado).map((c) => c.id);
  const passing = new Set(results.filter((r) => r.aprobado).map((r) => r.id));
  expect(expected.filter((id) => !passing.has(id))).toEqual([]);
});

test('seguridad, fidelidad, cálculos y límites sin ningún fallo', () => {
  const failed = results.flatMap((r) =>
    r.comprobaciones.filter((c) => !c.ok && CRITICAL.includes(c.metric)).map((c) => `${r.id}: ${c.name}`),
  );
  expect(failed).toEqual([]);
});
