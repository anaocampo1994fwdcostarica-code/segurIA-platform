// Panel «Motor de inteligencia artificial» (ADR 0034 §10): solo datos agregados y reales, sin
// contenido ni identificadores de titular. Se comprueban las consultas que se emiten.
const mockQuery = jest.fn();
jest.mock('../../src/database/models', () => ({ sequelize: { query: (...args) => mockQuery(...args) } }));
jest.mock('../../src/modules/insurance-intelligence/orchestration/agent-jobs.service', () => ({
  recover: jest.fn(async () => 0),
}));

const AppError = require('../../src/shared/errors/AppError');
const {
  getEngineOverview,
} = require('../../src/modules/insurance-intelligence/orchestration/ai-engine-metrics.service');

const admin = { userId: 'a', role: 'platform_admin' };
const rowsBySql = {
  'FROM agent_runs WHERE': [
    {
      agent: 'coverage_ai',
      runs: 4,
      succeeded: 3,
      simulated: 4,
      p50: 120.4,
      p95: 480.9,
      input_tokens: '1000',
      output_tokens: '200',
    },
  ],
};

function answer(sql) {
  if (/GROUP BY agent, stop_reason/.test(sql))
    return [
      { agent: 'coverage_ai', stop_reason: 'final', total: 3 },
      { agent: 'coverage_ai', stop_reason: 'step_limit', total: 1 },
    ];
  if (/error_code IS NOT NULL/.test(sql))
    return [
      { agent: 'coverage_ai', error_code: 'AI_TIMEOUT', total: 2 },
      { agent: 'coverage_ai', error_code: 'texto libre con datos del titular', total: 1 },
    ];
  if (/jsonb_array_elements/.test(sql))
    return [{ agent: 'coverage_ai', tool: 'buscar_clausulas', calls: 5, failed: 1 }];
  if (/FROM ai_provider_attempts/.test(sql)) return [{ agent: 'coverage_ai', nano: '1234567' }];
  if (/GROUP BY agent, status/.test(sql)) return [{ agent: 'coverage_ai', status: 'succeeded', total: 3 }];
  if (/GROUP BY agent, skip_reason/.test(sql)) return [{ agent: 'coverage_ai', skip_reason: 'QUOTA', total: 1 }];
  if (/GROUP BY agent, trigger_event/.test(sql))
    return [{ agent: 'coverage_ai', trigger_event: 'analysis_confirmed', total: 4 }];
  if (/FROM ai_budget/.test(sql)) return [{ committed: '250000000' }];
  if (/FROM agent_jobs/.test(sql) && /queued/.test(sql)) return [{ queued: 2, running: 1, orphaned: 1, oldest: 42 }];
  if (/FROM agent_runs/.test(sql)) return rowsBySql['FROM agent_runs WHERE'];
  throw new Error(`consulta no prevista: ${sql.slice(0, 60)}`);
}

beforeEach(() => mockQuery.mockImplementation(async (sql) => answer(sql)));

test('agrega por agente solo con datos reales y deja en cero a los que no se ejecutaron', async () => {
  const overview = await getEngineOverview(admin, { days: 7 });
  expect(overview.windowDays).toBe(7);
  expect(overview.agents).toHaveLength(8);
  const coverage = overview.agents.find((a) => a.agent === 'coverage_ai');
  expect(coverage).toMatchObject({
    label: 'CoverageAI',
    kind: 'model',
    runs: 4,
    succeeded: 3,
    failed: 1,
    successRate: 0.75,
    origin: { live: 0, simulated: 4 },
    durationMs: { p50: 120, p95: 481 },
    tokens: { input: 1000, output: 200 },
    costUsd: '0.001234567',
    stopReasons: { final: 3, step_limit: 1 },
    tools: [{ tool: 'buscar_clausulas', calls: 5, failed: 1 }],
    jobs: { byStatus: { succeeded: 3 }, skipReasons: { QUOTA: 1 }, byTrigger: { analysis_confirmed: 4 } },
  });
  const idle = overview.agents.find((a) => a.agent === 'cost_advisor');
  expect(idle).toMatchObject({
    kind: 'hybrid',
    runs: 0,
    successRate: null,
    costUsd: '0.000000000',
    durationMs: { p50: null, p95: null },
  });
  expect(overview.queue).toEqual({ queued: 2, running: 1, orphanedRecovered: 1, oldestQueuedAgeSec: 42 });
  expect(overview.budget).toMatchObject({ committedUsd: '0.250000000', autoReservePct: 20 });
  expect(overview.privacy).toMatch(/Sin contenido de documentos, conversaciones, memoria ni prompts/);
});

test('los códigos de error se filtran contra la lista blanca: texto libre nunca llega al panel', async () => {
  const coverage = (await getEngineOverview(admin, { days: 1 })).agents.find((a) => a.agent === 'coverage_ai');
  expect(coverage.errorCodes).toEqual([{ code: 'AI_TIMEOUT', count: 2 }]);
});

test('ninguna consulta toca contenido cifrado, conversaciones, memoria ni identifica titulares', async () => {
  await getEngineOverview(admin, { days: 30 });
  const sql = mockQuery.mock.calls.map(([text]) => text).join('\n');
  expect(sql).not.toMatch(
    /result_encrypted|content_encrypted|chat_messages|agent_memories|ai_interactions|user_id|prompt/i,
  );
  expect(sql).toMatch(/s->>'kind' = 'tool'/);
  // Solo lectura.
  expect(sql).not.toMatch(/\b(INSERT|UPDATE|DELETE)\b/i);
});

test('solo el administrador de la plataforma y solo con ventanas conocidas', async () => {
  await expect(getEngineOverview({ userId: 'u', role: 'insured' }, { days: 7 })).rejects.toBeInstanceOf(AppError);
  await expect(getEngineOverview({ userId: 'm', role: 'insurer_manager' }, { days: 7 })).rejects.toMatchObject({
    status: 403,
  });
  await expect(getEngineOverview(admin, { days: 5 })).rejects.toMatchObject({ status: 400 });
});
