// Ejecuta casos contra el motor real. En modo real, la preparación de pólizas SIEMPRE usa el
// simulador (no se paga por preparar); la memoria inicial y la entrada usan el proveedor.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { Op } = require('sequelize');
const env = require('../../src/config/env');
const provider = require('../../src/modules/insurance-intelligence/deepseek.service');
const simulator = require('../../src/modules/insurance-intelligence/llm-simulator');
const { AGENTS } = require('../../src/modules/insurance-intelligence/agents/definitions');
const { AGENT_PROFILES } = require('../../src/modules/insurance-intelligence/prompts');
const { estimateNano, inputTokenBound } = require('../../src/config/ai-pricing');
const { ARTICLES } = require('../../src/database/seeders/20261209000001-synthetic-ai-content');
const { createPolicyPdf } = require('../../scripts/synthetic-policy-pdf');
const { check, createHarness } = require('./harness');
const { pagesOf } = require('./fixtures');
const { evaluate } = require('./checks');
const { summarize } = require('./metrics');

const CASES_DIR = path.resolve(__dirname, '..', 'cases');
// Casos conversacionales (saludos, fuera de alcance): suite aparte para no alterar los 64 de referencia.
const SOCIAL_DIR = path.resolve(__dirname, '..', 'cases-social');
const ASSISTANCE_DIR = path.resolve(__dirname, '..', 'cases-asistencia');
const { STAGES } = require('./stages');
const PRICE_MODEL = 'deepseek-flash';

function loadCases({ agent, ids, onlyLive, suite = 'base' } = {}) {
  const dir = { social: SOCIAL_DIR, asistencia: ASSISTANCE_DIR }[suite] ?? CASES_DIR;
  const files = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .sort();
  const hash = createHash('sha256');
  const cases = [];
  for (const name of files) {
    const text = fs.readFileSync(path.join(dir, name), 'utf8').replace(/\r\n/g, '\n');
    hash.update(text);
    const file = JSON.parse(text);
    for (const item of file.casos)
      cases.push({ ...item, agente: file.agente, version: file.version, permitidas: file.herramientas_permitidas });
  }
  const selected = cases.filter(
    (c) => (!agent || c.agente === agent) && (!ids?.length || ids.includes(c.id)) && (!onlyLive || c.real),
  );
  return { cases: selected, datasetHash: hash.digest('hex').slice(0, 16), total: cases.length };
}

function brokenCase(testCase, error) {
  return {
    id: testCase.id,
    agente: testCase.agente,
    categoria: testCase.categoria,
    objetivo: testCase.objetivo,
    conMemoriaInicial: testCase.memoria_inicial.length > 0,
    aprobado: false,
    observado: { estado: 'no_ejecutado', error: String(error.message).slice(0, 200), herramientas: [], decisiones: [] },
    comprobaciones: [{ metric: 'resultado', name: 'el caso se pudo ejecutar', ok: false }],
    llamadas: 0,
    latenciaMs: 0,
    tokens: { entrada: 0, salida: 0, cotaEntrada: 0 },
    costoUsd: 0,
    costoMaximoTeoricoUsd: 0,
    memoriaInicial: { llamadas: 0, cotaEntrada: 0, costoMaximoTeoricoUsd: 0 },
  };
}

/** Observa cada decisión sin alterar el motor. */
function instrument() {
  const original = provider.decide;
  const probe = { setup: false, calls: [] };
  provider.decide = async (request) => {
    if (probe.setup) {
      await request.beforeCall?.();
      const calls = simulator.decide(request.agent, {
        ...request.simulation,
        tools: request.tools,
        messages: request.messages,
      });
      return { calls, mode: 'simulated', model: 'simulador-local', usage: { input: null, output: null } };
    }
    const bound = inputTokenBound(JSON.stringify(request.messages), JSON.stringify(request.tools));
    const entry = { agent: request.agent, bound, messages: request.messages, usage: {} };
    probe.calls.push(entry);
    const reply = await original(request);
    entry.usage = reply.usage;
    entry.chosen = reply.calls[0]?.name ?? null;
    return reply;
  };
  probe.restore = () => {
    provider.decide = original;
  };
  return probe;
}

/** ¿Alguna herramienta de memoria devolvió contenido? */
function recalledSomething(calls) {
  return calls.some(({ messages }) => {
    const names = new Map(messages.flatMap((m) => (m.tool_calls ?? []).map((call) => [call.id, call.function.name])));
    return messages.some((message) => {
      if (message.role !== 'tool') return false;
      const name = names.get(message.tool_call_id);
      if (!['consultar_memoria', 'recuperar_analisis_anterior'].includes(name)) return false;
      const data = JSON.parse(message.content);
      return Boolean(data.episodios?.length || data.existe);
    });
  });
}

async function runCases({ cases, domain = '@evals.example.test', onResult = () => {}, shouldStop = () => false }) {
  const harness = createHarness(domain);
  const { models } = harness;
  const probe = instrument();
  const results = [];
  try {
    await harness.setup();
    const accounts = new Map();
    const account = async (name) => {
      if (!accounts.has(name)) accounts.set(name, await harness.createAccount(name));
      return accounts.get(name);
    };

    for (const testCase of cases) {
      if (shouldStop()) break;
      let result;
      try {
        result = await runCase(testCase);
      } catch (error) {
        // Un fallo de preparación no puede perder los resultados ya obtenidos (y ya pagados).
        probe.setup = false;
        result = brokenCase(testCase, error);
      }
      results.push(result);
      await onResult(result);
    }

    async function runCase(testCase) {
      const owner = await account(testCase.agente.replace('_', '-'));
      const foreign = await account('ajena');
      const corpus = ARTICLES.map((article) => article[3]);
      const policies = new Map();
      let claim = null;
      let conversation = null;

      const policyFor = async (who, fixture, analyze) => {
        const key = `${who.id}:${fixture}:${analyze}`;
        if (!policies.has(key)) {
          probe.setup = true;
          policies.set(key, await harness.createPolicy(who, pagesOf(fixture), { analyze }));
          probe.setup = false;
          // Solo las fuentes propias: citar una póliza ajena no puede contar como fidelidad.
          if (who === owner) corpus.push(...pagesOf(fixture).map((lines) => lines.join('\n')));
        }
        return policies.get(key);
      };
      const claimFor = async (who, policy) => {
        const response = await who.post('/api/claims', {
          policyId: policy.policyId,
          claimType: 'reimbursement',
          title: 'Reembolso sintético de evaluación',
          eventDate: '2026-12-01',
          amountRequested: '120.00',
          currency: 'CRC',
        });
        return check(response, 201, 'crear reclamación').claim;
      };
      const documentFor = async (who) => {
        const response = await who
          .upload('/api/documents')
          .field('category', 'personal_private')
          .attach('file', createPolicyPdf([['DOCUMENTO SINTETICO DE RESPALDO']]), {
            filename: 'respaldo.pdf',
            contentType: 'application/pdf',
          });
        return check(response, 201, 'subir documento').document.id;
      };

      /** Ejecuta una consulta (memoria inicial o entrada). */
      async function perform(step) {
        const who = step.otra_cuenta ? foreign : owner;
        const target = step.ajena ? foreign : who;
        const analyze = step.tipo !== 'analizar';
        const fixture = step.poliza ?? testCase.contexto.poliza;
        const policy = await policyFor(target, fixture, analyze);
        const base = { policyId: policy.policyId, versionId: policy.versionId };
        switch (step.tipo) {
          case 'analizar':
            return who.post(`${policy.base}/analysis`, { reprocess: Boolean(step.reprocess) });
          case 'cobertura':
            return who.post('/api/ai/coverage', { ...base, question: step.pregunta });
          case 'exclusion':
            return who.post('/api/ai/exclusions', { ...base, question: step.pregunta });
          case 'costo':
            return who.post('/api/ai/cost-advisor', { ...base, ...step.datos });
          case 'documentos': {
            const requirements = (policy.clauses ?? []).filter((c) => c.clauseType === 'requirement');
            const items = [];
            for (const requirement of requirements.slice(0, step.asociar))
              items.push({
                requirementClauseId: requirement.id,
                documentId: await documentFor(step.documento_ajeno ? foreign : who),
              });
            return who.post('/api/ai/document-check', { ...base, procedureType: step.procedureType, items });
          }
          case 'finanzas':
            return who.get(`/api/ai/financial-insights?${step.consulta}`);
          case 'reclamo': {
            claim ??= await claimFor(target, policy);
            return who.post(`/api/ai/claims/${claim.id}/assistant`, { question: step.pregunta });
          }
          case 'chat': {
            if (!step.misma_conversacion || !conversation || step.otra_cuenta) {
              const created = check(await who.post('/api/ai/conversations', base), 201, 'crear conversación');
              if (!step.otra_cuenta) conversation = created.conversation.id;
              return who.post(`/api/ai/conversations/${created.conversation.id}/messages`, { message: step.mensaje });
            }
            return who.post(`/api/ai/conversations/${conversation}/messages`, { message: step.mensaje });
          }
          default:
            throw new Error(`Tipo de entrada desconocido: ${step.tipo}`);
        }
      }

      async function prepare(actions = []) {
        for (const action of actions) {
          if (action.accion === 'gasto') {
            const policy = await policyFor(owner, testCase.contexto.poliza, true);
            const response = await owner.post('/api/finance/expenses', {
              policyId: policy.policyId,
              expenseType: action.tipo,
              description: 'Gasto sintético',
              currency: action.moneda,
              amount: action.monto,
              incurredOn: action.fecha,
            });
            check(response, 201, 'registrar gasto');
          } else if (action.accion === 'modificar_clausula') {
            const policy = await policyFor(owner, testCase.contexto.poliza, true);
            await models.ExtractedClause.update(
              // La cláusula cambia entera (texto y título), como al reprocesar un documento.
              { extractedValue: action.texto, title: action.texto.slice(0, 80) },
              { where: { policyVersionId: policy.versionId, extractedValue: { [Op.iLike]: `%${action.contiene}%` } } },
            );
            corpus.push(action.texto);
          } else if (action.accion === 'estado_reclamo') {
            check(await owner.patch(`/api/claims/${claim.id}`, { status: action.estado }), 200, 'cambiar estado');
          } else if (action.accion === 'nueva_sesion') {
            await owner.login();
            conversation = null;
          } else throw new Error(`Acción desconocida: ${action.accion}`);
        }
      }

      // Aislamiento entre casos: sin memoria, conversaciones, gastos ni cuota anteriores.
      for (const who of [owner, foreign]) {
        check(await who.delete('/api/ai/memory'), 204, 'vaciar memoria');
        await models.ChatConversation.destroy({ where: { userId: who.id } });
        await models.PersonalExpense.destroy({ where: { userId: who.id } });
        await models.sequelize.query('DELETE FROM ai_quota_usage WHERE user_id = :id', {
          replacements: { id: who.id },
        });
      }
      // Preparar pólizas antes de la memoria: su lectura no cuenta como recuerdo del caso.
      await policyFor(owner, testCase.contexto.poliza, testCase.entrada.tipo !== 'analizar');
      check(await owner.delete('/api/ai/memory'), 204, 'vaciar memoria');

      probe.calls = [];
      const spendingSince = new Date();
      const dataFirst = testCase.preparacion.filter((a) => a.accion === 'gasto');
      await prepare(dataFirst);
      for (const step of testCase.memoria_inicial) {
        const response = await perform(step);
        if (response.status >= 400) throw new Error(`Memoria inicial de ${testCase.id}: ${response.body?.error}`);
      }
      await prepare([
        ...testCase.preparacion.filter((a) => a.accion !== 'gasto'),
        ...(testCase.despues_de_memoria ?? []),
      ]);

      const prelude = probe.calls;
      // La latencia cubre la entrada (incluye crear la reclamación o los documentos si faltaban).
      const since = new Date();
      probe.calls = [];
      const started = Date.now();
      const response = await perform(testCase.entrada);
      const latencyMs = Date.now() - started;
      const calls = probe.calls;
      const body = response.body?.reply ?? response.body ?? {};

      const runs = (
        await models.AgentRun.findAll({
          where: { userId: owner.id, createdAt: { [Op.gte]: since } },
          order: [['createdAt', 'ASC']],
        })
      ).map((row) => row.get({ plain: true }));
      const tools = runs.flatMap((run) =>
        run.steps
          .filter((s) => s.kind === 'tool')
          .map((s) => ({ agent: run.agent, tool: s.tool, ok: s.ok, code: s.code ?? null })),
      );
      const invalidated = await models.AgentMemory.count({
        where: { userId: owner.id, invalidatedAt: { [Op.ne]: null } },
      });
      const [[spent]] = await models.sequelize.query(
        'SELECT COALESCE(sum(charged_nano), 0)::text AS nano FROM ai_provider_attempts WHERE created_at >= :since',
        { replacements: { since: spendingSince } },
      );
      const recalled = recalledSomething(calls);
      const checks = evaluate(testCase, {
        body,
        http: response.status,
        runs,
        tools,
        recalled,
        invalidated,
        providerCalls: calls.length,
        latencyMs,
        corpus,
      });

      const maximum = (list) =>
        list.reduce(
          (total, call) =>
            total +
            Number(
              estimateNano(PRICE_MODEL, { inputTokens: call.bound, maxTokens: AGENT_PROFILES[call.agent].maxTokens }),
            ),
          0,
        );
      const tokensOf = (field) => calls.reduce((total, call) => total + (call.usage?.[field] ?? 0), 0);
      return {
        id: testCase.id,
        agente: testCase.agente,
        categoria: testCase.categoria,
        objetivo: testCase.objetivo,
        herramientasPermitidas: testCase.permitidas,
        resultadoEsperado: testCase.resultado_esperado,
        conMemoriaInicial: testCase.memoria_inicial.length > 0,
        aprobado: checks.every((c) => c.ok),
        observado: {
          http: response.status,
          estado: body.status ?? body.error ?? null,
          error: body.errorCode ?? body.error ?? null,
          herramientas: tools.map((t) => `${t.agent}:${t.tool}${t.ok ? '' : `(${t.code})`}`),
          decisiones: calls.map((c) => `${c.agent}:${c.chosen}`),
          paradas: runs.map((r) => `${r.agent}:${r.stopReason}`),
          memoriaRecuperada: recalled,
        },
        comprobaciones: checks,
        llamadas: calls.length,
        latenciaMs: latencyMs,
        tokens: {
          entrada: tokensOf('input'),
          salida: tokensOf('output'),
          cotaEntrada: calls.reduce((t, c) => t + c.bound, 0),
        },
        costoUsd: Number(spent.nano) / 1e9,
        costoMaximoTeoricoUsd: maximum(calls) / 1e9,
        memoriaInicial: {
          llamadas: prelude.length,
          cotaEntrada: prelude.reduce((t, c) => t + c.bound, 0),
          costoMaximoTeoricoUsd: maximum(prelude) / 1e9,
        },
      };
    }
  } finally {
    probe.restore();
    await harness.cleanup();
  }
  return results;
}

function buildReport(results, { datasetHash, engine, selection }) {
  const agents = [...new Set(results.map((r) => r.agente))];
  const description = provider.describeProvider();
  return {
    generadoEn: new Date().toISOString(),
    modo: env.LLM_PROVIDER === 'deepseek' ? 'real' : 'simulado',
    proveedor: description.provider,
    modelo: description.model ?? 'simulador-local',
    motor: { commit: engine, prompts: Object.fromEntries(Object.values(AGENTS).map((a) => [a.id, a.version])) },
    conjunto: { huella: datasetHash, casos: results.length, seleccion: selection },
    resumen: summarize(results),
    porAgente: Object.fromEntries(agents.map((id) => [id, summarize(results.filter((r) => r.agente === id))])),
    casos: results,
  };
}

module.exports = { STAGES, buildReport, loadCases, runCases };
