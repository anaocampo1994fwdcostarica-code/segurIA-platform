// ADR 0032 contra seguria_test con proveedor SIMULADO: una ejecución iniciada ANTES de un borrado
// no puede recrear la memoria eliminada. La carrera se reproduce deteniendo el motor en su última
// decisión, borrando mientras tanto y dejándolo terminar.
// ADR 0034: se mide cada agente por separado; sin vaciado automático en segundo plano.
process.env.AGENT_JOBS_ENABLED = 'false';
process.env.RATE_LIMIT_MAX = '10000';
const { createHarness } = require('../../evals/lib/harness');
const { pagesOf } = require('../../evals/lib/fixtures');
const provider = require('../../src/modules/insurance-intelligence/deepseek.service');
const consent = require('../../src/modules/identity-access/ai-consent.service');
const memory = require('../../src/modules/insurance-intelligence/agent-memory.service');

jest.setTimeout(60_000);
const harness = createHarness('@carrera.example.test');
const { models } = harness;
let owner;
let policy;

beforeAll(async () => {
  await harness.setup();
  owner = await harness.createAccount('titular');
  policy = await harness.createPolicy(owner, pagesOf('base'));
});

afterAll(async () => {
  await harness.cleanup();
  await models.sequelize.close();
});

const memories = () => models.AgentMemory.count({ where: { userId: owner.id } });
const target = () => ({ policyId: policy.policyId, versionId: policy.versionId });
const ask = (question = '¿Qué cobertura tengo por hospitalización?') =>
  owner.post('/api/ai/coverage', { ...target(), question }).then((response) => response);
const grant = (decision) => owner.put('/api/privacy/consents/ai_processing', { decision });
async function conversation() {
  const created = await owner.post('/api/ai/conversations', target());
  return created.body.conversation.id;
}
const say = (id, message = '¿Qué cobertura tengo por hospitalización?') =>
  owner.post(`/api/ai/conversations/${id}/messages`, { message }).then((response) => response);

/** Detiene el motor justo antes de la decisión que cumple `when`, ejecuta `during` y lo suelta. */
async function whilePaused(start, during, when = (request) => request.simulation.state.observations.length > 0) {
  const original = provider.decide;
  let reached;
  let release;
  const paused = new Promise((resolve) => (reached = resolve));
  const gate = new Promise((resolve) => (release = resolve));
  let stopped = false;
  const spy = jest.spyOn(provider, 'decide').mockImplementation(async (request) => {
    if (!stopped && when(request)) {
      stopped = true;
      reached();
      await gate;
    }
    return original(request);
  });
  try {
    const running = start();
    await paused;
    await during();
    release();
    return await running;
  } finally {
    release();
    spy.mockRestore();
  }
}

beforeEach(async () => {
  await grant('granted');
  await owner.delete('/api/ai/memory');
});

test('control: sin borrado, la ejecución guarda su recuerdo', async () => {
  const response = await whilePaused(ask, async () => {});
  expect(response.body.status).toBe('answered');
  expect(await memories()).toBe(1);
});

test('borrar toda la memoria durante la ejecución impide recrearla; la siguiente sí guarda', async () => {
  const response = await whilePaused(ask, async () => {
    expect((await owner.delete('/api/ai/memory')).status).toBe(204);
  });
  expect(response.body.status).toBe('answered');
  expect(await memories()).toBe(0);
  expect((await ask()).body.status).toBe('answered');
  expect(await memories()).toBe(1);
});

test('borrar UN recuerdo que la ejecución en curso volvería a escribir: no reaparece', async () => {
  await ask();
  const [row] = await models.AgentMemory.findAll({ where: { userId: owner.id } });
  await whilePaused(ask, async () => {
    expect((await owner.delete(`/api/ai/memory/${row.id}`)).status).toBe(204);
  });
  expect(await memories()).toBe(0);
});

test('un identificador ajeno o inexistente responde 404 y no invalida nada', async () => {
  const before = await consent.memoryGeneration(owner.ctx);
  expect((await owner.delete('/api/ai/memory/00000000-0000-4000-8000-000000000000')).status).toBe(404);
  expect(await consent.memoryGeneration(owner.ctx)).toBe(before);
});

test('revocar y volver a autorizar durante la ejecución no permite escribir lo anterior', async () => {
  await whilePaused(ask, async () => {
    await grant('revoked');
    await grant('granted');
  });
  expect(await memories()).toBe(0);
  await ask();
  expect(await memories()).toBe(1);
});

test('revocar durante la ejecución la detiene antes de la siguiente decisión', async () => {
  const response = await whilePaused(ask, () => grant('revoked'));
  expect(response.body.error).toBe('AI_CONSENT_REQUIRED');
  expect(await memories()).toBe(0);
});

test('borrar la memoria durante una delegación tampoco deja el escenario del especialista', async () => {
  const id = await conversation();
  const response = await whilePaused(
    () => say(id, 'Estime un gasto de CRC 500000 con deducible 100000 y copago 20%'),
    () => owner.delete('/api/ai/memory'),
    (request) => request.agent === 'cost_advisor',
  );
  expect(response.body.reply.calculation.estimatedInsurer).toBe('320000.00');
  expect(await memories()).toBe(0);
});

test('borrar la conversación durante el envío: 404, sin mensajes, memoria ni contenido huérfano', async () => {
  const id = await conversation();
  const since = new Date();
  const response = await whilePaused(
    () => say(id),
    async () => {
      expect((await owner.delete(`/api/ai/conversations/${id}`)).status).toBe(204);
    },
  );
  expect(response.status).toBe(404);
  expect(await models.ChatMessage.count({ where: { conversationId: id } })).toBe(0);
  expect(await memories()).toBe(0);
  const rows = await models.AiInteraction.findAll({ where: { userId: owner.id, agent: 'seguro_chat' } });
  const fresh = rows.filter((row) => row.createdAt >= since);
  expect(fresh.length).toBeGreaterThan(0);
  expect(fresh.every((row) => row.resultEncrypted === null)).toBe(true);
  expect(await models.AiCitation.count({ where: { aiInteractionId: fresh.map((row) => row.id) } })).toBe(0);
});

test('sin generación capturada o con una anterior no se escribe; con escrituras simultáneas, nada sobrevive', async () => {
  const scope = (memoryGeneration) => ({ version: target(), memoryGeneration });
  const content = { topics: [], statements: ['Dato sintético.'] };
  const write = (generation, n) =>
    memory.remember(owner.ctx, 'coverage_ai', { scope: scope(generation), content, source: [`s${n}`] });
  await write(undefined, 0);
  expect(await memories()).toBe(0);
  const captured = await consent.memoryGeneration(owner.ctx);
  await write(captured, 1);
  expect(await memories()).toBe(1);
  // Escrituras de una ejecución anterior compitiendo con el borrado en conexiones distintas.
  await Promise.all([write(captured, 2), write(captured, 3), memory.forgetOwn(owner.ctx), write(captured, 4)]);
  await write(captured, 5);
  expect(await memories()).toBe(0);
});

test('la exportación refleja el borrado individual', async () => {
  await ask();
  await owner.post('/api/ai/exclusions', { ...target(), question: '¿Se excluyen las cirugías estéticas?' });
  const [first] = (await owner.get('/api/ai/memory')).body.memories;
  await owner.delete(`/api/ai/memory/${first.id}`);
  const exported = await owner.get('/api/privacy/export');
  expect(exported.body.agentMemory.memories).toHaveLength(1);
  expect(exported.body.agentMemory.memories[0].id).not.toBe(first.id);
});

test('la baja de cuenta durante una ejecución impide nuevas escrituras', async () => {
  const leaving = await harness.createAccount('saliente');
  const own = await harness.createPolicy(leaving, pagesOf('base'));
  await whilePaused(
    () =>
      leaving
        .post('/api/ai/coverage', {
          policyId: own.policyId,
          versionId: own.versionId,
          question: '¿Qué cobertura tengo por hospitalización?',
        })
        .then((response) => response),
    async () => {
      expect((await leaving.closeAccount()).status).toBeLessThan(300);
    },
  );
  expect(await models.AgentMemory.count({ where: { userId: leaving.id } })).toBe(0);
  expect(await models.AgentRun.count({ where: { userId: leaving.id } })).toBe(0);
});
