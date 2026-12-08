// Barreras de configuración de IA y carga del contenido sintético.
function loadEnv(variables) {
  const exit = jest.spyOn(process, 'exit').mockImplementation(() => {
    throw new Error('process.exit');
  });
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  const previous = { ...process.env };
  try {
    let env;
    Object.assign(process.env, variables);
    jest.isolateModules(() => {
      env = require('../../src/config/env');
    });
    return { env };
  } catch {
    return { message: log.mock.calls.flat().join(' ') };
  } finally {
    process.env = previous;
    exit.mockRestore();
    log.mockRestore();
  }
}

test('la IA queda deshabilitada por defecto', () => {
  expect(loadEnv({}).env.LLM_PROVIDER).toBe('disabled');
});

test('el proveedor real exige clave', () => {
  expect(loadEnv({ LLM_PROVIDER: 'deepseek', DEEPSEEK_API_KEY: '' }).message).toContain('DEEPSEEK_API_KEY');
});

test('modelo económico y presupuesto cero por defecto', () => {
  expect(loadEnv({}).env).toMatchObject({
    LLM_MODEL: 'deepseek-flash',
    AI_BUDGET_USD: '0',
    AI_THINKING_DISABLED_AGENTS: ['cost_advisor', 'document_check', 'financial_insights'],
  });
});

test('configuración de modelo y presupuesto: se rechaza lo que impediría controlar el gasto', () => {
  const real = { LLM_PROVIDER: 'deepseek', DEEPSEEK_API_KEY: 'clave-sintetica' };
  expect(loadEnv({ ...real, LLM_MODEL: 'deepseek-chat' }).message).toContain('precio');
  expect(loadEnv({ AI_BUDGET_USD: '1e3' }).message).toContain('AI_BUDGET_USD');
  expect(loadEnv({ AI_THINKING_DISABLED_AGENTS: 'otro' }).message).toContain('AI_THINKING_DISABLED_AGENTS');
});

// ADR 0030: la excepción de demo exige AI_DEMO_ENABLED; producción sigue bloqueada con ella.
test.each([
  { APP_ENV: 'production', AI_DEMO_ENABLED: 'true' },
  { NODE_ENV: 'production', AI_DEMO_ENABLED: 'true' },
])('AI_DEMO_ENABLED no abre otros entornos (%o)', (target) => {
  expect(loadEnv({ ...target, LLM_PROVIDER: 'simulated' }).message).toContain('deshabilitada en demo y producción');
});

test.each([{ NODE_ENV: 'production' }, { APP_ENV: 'production' }, { APP_ENV: 'demo' }])(
  'la IA no puede habilitarse fuera de entornos locales (%o)',
  (target) => {
    expect(loadEnv({ ...target, LLM_PROVIDER: 'simulated' }).message).toContain('deshabilitada en demo y producción');
  },
);

test('el contenido sintético se inserta de forma idempotente y marcado como ficticio', async () => {
  const seeder = require('../../src/database/seeders/20261209000001-synthetic-ai-content');
  const query = jest.fn();
  const sequelize = { query, transaction: (fn) => fn('tx') };
  await seeder.up({ sequelize });
  await seeder.down();
  expect(query.mock.calls.every(([sql]) => sql.includes('ON CONFLICT DO NOTHING'))).toBe(true);
  expect(seeder.ARTICLES.every(([, , , content]) => content.includes('sintético'))).toBe(true);
});

test('el seed manual verifica identidad antes de escribir y cierra la conexión', async () => {
  const order = [];
  const close = jest.fn();
  jest.doMock('sequelize', () => ({
    Sequelize: jest.fn(() => ({ transaction: (fn) => fn('tx'), close })),
  }));
  jest.doMock('../../src/config/manual-migration-config', () => ({
    loadManualMigrationEnv: () => ({}),
    assertManualMigrationIdentity: async () => order.push('identidad'),
    assertManualTransactionIdentity: async () => order.push('transacción'),
  }));
  jest.doMock('../../src/database/seeders/20261209000001-synthetic-ai-content', () => ({
    apply: async () => order.push('seed'),
  }));
  const log = jest.spyOn(console, 'log').mockImplementation(() => {});
  let runner;
  jest.isolateModules(() => {
    runner = require('../../src/config/run-manual-ai-seed');
  });
  await runner.main();
  expect(order).toEqual(['identidad', 'transacción', 'seed']);
  expect(close).toHaveBeenCalled();
  log.mockRestore();
});
