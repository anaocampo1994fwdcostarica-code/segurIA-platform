// Orquestación interna de agentes (ADR 0034). ÚNICA superficie pública de este directorio: los
// demás módulos usan emitSafely, runInline, view/views, cancelForUser y eraseOwn.
//   - El servicio de dominio escribe el evento en la bandeja (outbox) EN SU transacción; la ruta lo emite
//     al confirmar y el reconciliador recupera lo que un cierre dejó sin encolar (reconciler.js).
//   - Cada evento del catálogo (triggers.js) se convierte en trabajos idempotentes (agent_jobs).
//   - El vaciado ejecuta como máximo unos pocos trabajos y termina: no hay temporizadores ni demonio.
//   - Todo gasto pasa antes por las guardas (guards.js); lo determinista no llama al modelo.
const { randomUUID } = require('node:crypto');
const { sequelize } = require('../../../database/models');
const env = require('../../../config/env');
const AppError = require('../../../shared/errors/AppError');
const { ownerScope } = require('../../../shared/access/access-context');
const consent = require('../../identity-access/ai-consent.service');
const provider = require('../deepseek.service');
const reader = require('../policy-reader.service');
const { getAgent } = require('../agents/definitions');
const { KNOWN_ERROR_CODES, safeErrorCode } = require('./constants');
const { handlers } = require('./handlers');
const { resultStatus, systemContext } = require('./job-context');
const { idempotencyKey, inputHash } = require('./input-hash');
const guards = require('./guards');
const queue = require('./job-queue');
const outbox = require('./outbox');
const reconciler = require('./reconciler');
const results = require('./results.service');
const { CHAIN, EVENTS } = require('./triggers');

const WORKER_ID = randomUUID();
// ADR 0035: trabajos en cola que pidió una persona EN ESTE PROCESO. Vive solo en memoria a propósito:
// tras un reinicio nadie los ha autorizado y quedan pendientes.
const grants = new Set();
const queueScope = () => ({ includeParked: provider.isAuthorized(), granted: [...grants] });
// Desenlaces de una ejecución con modelo que no entregan una respuesta útil.
const UNHELPFUL_RESULTS = new Set(['blocked_by_validator', 'insufficient_info']);

const INLINE_EVENTS = Object.keys(EVENTS).filter((name) => EVENTS[name].inline);
const QUEUE_EVENTS = Object.keys(EVENTS).filter((name) => !EVENTS[name].inline);

// Omisiones que dependen de algo que puede cambiar: un evento posterior puede reintentarlas.
const TRANSIENT_SKIPS = new Set([
  'CONSENT_REQUIRED',
  'CONSENT_REVOKED',
  'QUOTA',
  'AUTO_LIMIT',
  'BUDGET',
  'AI_DISABLED',
  'AWAITING_AUTHORIZATION',
]);

function logProblem(scope, error) {
  // Solo un código de la lista blanca: nunca mensajes, datos del titular ni texto del proveedor.
  // eslint-disable-next-line no-console
  console.error(`Orquestación de agentes (${scope}): ${safeErrorCode(error)}`);
}

/** Motivo de omisión -> error de negocio para las solicitudes explícitas en línea. */
function errorForSkip(reason) {
  switch (reason) {
    case 'CONSENT_REQUIRED':
    case 'CONSENT_REVOKED':
      return new AppError(403, 'AI_CONSENT_REQUIRED', 'Debe autorizar el procesamiento con IA antes de continuar');
    case 'QUOTA':
    case 'AUTO_LIMIT':
      return new AppError(429, 'AI_QUOTA_EXCEEDED', 'Alcanzó el límite diario de consultas con IA');
    case 'AI_DISABLED':
    case 'BUDGET':
      return new AppError(503, 'AI_UNAVAILABLE', 'El servicio de IA no está disponible');
    case 'AWAITING_AUTHORIZATION':
      return new AppError(403, 'AI_REAL_NOT_AUTHORIZED', 'El procesamiento con IA real no está autorizado');
    case 'NOT_CONFIRMED':
      return new AppError(409, 'ANALYSIS_NOT_READY', 'No hay un análisis confirmado de la póliza');
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------------------------
// Registro de trabajos (encolar)
// ---------------------------------------------------------------------------------------------

/**
 * Decide qué hacer con un agente para un evento: nada (resultado vigente), omitirlo con motivo, o
 * encolarlo. Nunca llama al modelo. @returns {{ outcome: 'current'|'skipped'|'queued', reason?, job? }}
 */
async function register(ctx, event, agentId, payload, { parentJobId = null } = {}) {
  const def = EVENTS[event];
  const handler = handlers[agentId];
  const plan = await handler.plan(ctx, payload);
  const dropParked = (keepId) =>
    provider.mode() === 'live'
      ? queue.closeParked({
          userId: ctx.userId,
          agent: agentId,
          subjectType: plan.subject.type,
          subjectId: plan.subject.id,
          subjectKey: plan.subject.key,
          keepId,
        })
      : null;
  if (plan.skip === 'RESULT_CURRENT') {
    await dropParked();
    return { outcome: 'current', reason: 'RESULT_CURRENT', plan };
  }

  const agentVersion = getAgent(agentId).version;
  const hash = inputHash(plan.material);
  const entry = {
    userId: ctx.userId,
    agent: agentId,
    triggerEvent: event,
    triggerMode: def.mode,
    subjectType: plan.subject.type,
    subjectId: plan.subject.id,
    subjectKey: plan.subject.key,
    policyId: plan.subject.policyId ?? null,
    policyVersionId: plan.subject.versionId ?? null,
    agentVersion,
    inputHash: hash,
    idempotencyKey: idempotencyKey({
      agent: agentId,
      agentVersion,
      subjectType: plan.subject.type,
      subjectId: plan.subject.id,
      subjectKey: plan.subject.key,
      inputHash: hash,
    }),
    parentJobId,
  };

  // Resultado vigente con la misma huella: no se encola (caché).
  if (handler.kind) {
    const existing = await results.current(ctx, {
      agent: agentId,
      subjectType: plan.subject.type,
      subjectId: plan.subject.id,
      subjectKey: plan.subject.key,
      resultKey: plan.subject.resultKey ?? 'current',
    });
    if (
      existing &&
      existing.inputHash === hash &&
      existing.agentVersion === agentVersion &&
      existing.status !== 'provider_error'
    ) {
      // Un resultado simulado no vale como vigente cuando el proveedor es real: se encola otro trabajo.
      const simulatedStale = provider.mode() === 'live' && existing.mode === 'simulated';
      // Una solicitud EXPLÍCITA tampoco da por vigente un resultado sin respuesta útil de una ejecución
      // con modelo (bloqueado por el validador o sin información): quien pulsa «actualizar» espera un
      // intento nuevo. Los eventos automáticos sí lo respetan: no repiten un fallo solos ni gastan.
      const retryUnhelpful =
        def.mode === 'explicit' && UNHELPFUL_RESULTS.has(existing.status) && existing.mode !== 'none';
      if (!simulatedStale && !retryUnhelpful) {
        await dropParked();
        return { outcome: 'current', reason: 'RESULT_CURRENT', plan };
      }
      // La clave depende del resultado que se reintenta: dos clics seguidos comparten el trabajo nuevo
      // (no se duplica) y, cuando termina, el siguiente refresco parte de otro resultado.
      entry.idempotencyKey = inputHash(
        retryUnhelpful
          ? { previous: entry.idempotencyKey, retryOf: existing.id }
          : { previous: entry.idempotencyKey, mode: 'live' },
      );
    }
  }

  const blocked = plan.skip ?? (await guards.enqueueGuard(ctx));
  const { job, created } = await queue.enqueue(
    blocked ? { ...entry, status: 'skipped', skipReason: blocked } : { ...entry, status: 'queued' },
  );
  await dropParked(job.id);
  if (created) return blocked ? { outcome: 'skipped', reason: blocked, job, plan } : { outcome: 'queued', job, plan };
  return reuse(job, def, blocked, plan);
}

/** El trabajo ya existía con la misma clave: se reutiliza, o se reabre si procede. */
async function reuse(job, def, blocked, plan) {
  if (['queued', 'running'].includes(job.status))
    return blocked ? { outcome: 'skipped', reason: blocked, job, plan } : { outcome: 'queued', job, plan };
  if (blocked) return { outcome: 'skipped', reason: blocked, job, plan };
  if (job.status === 'succeeded') return { outcome: 'current', reason: 'RESULT_CURRENT', job, plan };
  const explicit = def.mode === 'explicit';
  const reopenable = job.status === 'skipped' ? explicit || TRANSIENT_SKIPS.has(job.skipReason) : explicit;
  // Una autorización anterior no se hereda al reabrir: la concede de nuevo quien lo pida.
  grants.delete(job.id);
  const reopened = reopenable ? await queue.requeue(job.id, { mode: def.mode, includeFailed: explicit }) : null;
  if (reopened) return { outcome: 'queued', job: reopened, plan };
  const reason =
    job.status === 'failed' ? (job.attempts >= job.maxAttempts ? 'ATTEMPTS_EXCEEDED' : 'FAILED') : job.skipReason;
  return { outcome: 'skipped', reason, job, plan };
}

/** Registra los agentes del evento. En modo seguro un fallo de un agente no afecta a los demás. */
async function registerAll(ctx, event, payload, { safe }) {
  const def = EVENTS[event];
  const summary = { queued: 0, skipped: [], registered: [] };
  for (const agentId of def.agents) {
    try {
      const entry = await register(ctx, event, agentId, payload);
      if (entry.outcome === 'queued') {
        summary.queued += 1;
        summary.registered.push({ agentId, ...entry });
      } else {
        summary.skipped.push(entry.reason);
        summary.registered.push({ agentId, ...entry });
      }
      // Sin trabajo pendiente del padre, el siguiente de la cadena decide por su cuenta (caché).
      // También si el padre se omite porque la póliza no tiene requisitos confirmados.
      const next = CHAIN[agentId];
      if (next && (entry.outcome === 'current' || entry.reason === 'NO_REQUIREMENTS')) {
        const child = await register(ctx, event, next, payload, { parentJobId: entry.job?.id ?? null });
        if (child.outcome === 'queued') summary.queued += 1;
        else summary.skipped.push(child.reason);
        summary.registered.push({ agentId: next, ...child });
      }
    } catch (error) {
      if (!safe) throw error;
      logProblem(`${event}/${agentId}`, error);
      summary.skipped.push('ERROR');
    }
  }
  return summary;
}

// ---------------------------------------------------------------------------------------------
// Ejecución
// ---------------------------------------------------------------------------------------------

/** Cierra un trabajo que falló o fue interrumpido por una condición conocida. */
function classify(error) {
  switch (error?.code) {
    case 'AI_CONSENT_REQUIRED':
      return { status: 'skipped', skipReason: 'CONSENT_REVOKED', refund: true };
    case 'AI_DEMO_SYNTHETIC_ONLY':
    case 'AI_UNAVAILABLE':
      return { status: 'skipped', skipReason: 'AI_DISABLED', refund: true };
    case 'AI_QUOTA_EXCEEDED':
      return { status: 'skipped', skipReason: 'QUOTA', refund: true };
    case 'AI_BUDGET_EXHAUSTED':
      return { status: 'skipped', skipReason: 'BUDGET', refund: true };
    case 'AI_REAL_NOT_AUTHORIZED':
      return { status: 'skipped', skipReason: 'AWAITING_AUTHORIZATION', refund: true };
    default:
      // Sin gasto no se pierde el intento; con gasto (o error desconocido) sí cuenta.
      return { status: 'failed', errorCode: safeErrorCode(error), refund: error?.code === 'AI_BUSY' };
  }
}

async function closeSafely(job, outcome, scope) {
  try {
    // Con el cerco: si el trabajo fue desplazado por otro trabajador, no escribe nada.
    await queue.finish(job.id, { ...outcome, leaseToken: job.leaseToken });
  } catch (error) {
    // El trabajo queda 'running' hasta que venza su arrendamiento y lo recupere recover().
    logProblem(scope, error);
  }
}

/**
 * Ejecuta un trabajo YA RECLAMADO (running). Siempre lo cierra: succeeded, skipped o failed, salvo que
 * haya sido DESPLAZADO (su arrendamiento venció y otro trabajador lo reclamó): entonces `fenced`, sin
 * escribir estado ni resultado. Cada escritura lleva el token de cerco del reclamo.
 * @returns {Promise<{ status, skipReason?, error? }>} `error` es el original (para solicitudes en línea).
 */
async function runClaimed(claimed, { ctx: given, payload: givenPayload } = {}) {
  const handler = handlers[claimed.agent];
  // ADR 0035: si lo pidió una persona se trata como solicitud explícita (cuota propia).
  const granted = grants.delete(claimed.id);
  const job = granted ? { ...claimed, triggerMode: 'explicit' } : claimed;
  // Un trabajo automático lleva `automatic`: no consume la cuota explícita (AI_DAILY_LIMIT).
  const ctx =
    given ??
    Object.freeze({
      ...systemContext(job.userId),
      automatic: job.triggerMode === 'automatic',
      ...(granted && { initiator: 'person' }),
    });
  try {
    const payload = givenPayload ?? handler.payloadFromJob(job);
    // Sin entrada reconstruible (p. ej. un trabajo en línea huérfano) no se puede ejecutar.
    if (!payload) throw new AppError(409, 'JOB_ORPHANED', 'El trabajo no puede reanudarse');
    // Se recalcula todo en este momento: propiedad, estado del trámite, cláusulas vigentes.
    const plan = await handler.plan(ctx, payload);
    const fence = { leaseToken: job.leaseToken };
    const stop = async (status, skipReason) =>
      (await queue.finish(job.id, { status, skipReason, refund: true, ...fence }))
        ? { status, skipReason }
        : { status: 'fenced' };
    if (plan.skip) {
      const stopped = await stop('skipped', plan.skip);
      if (plan.skip === 'NO_REQUIREMENTS' && CHAIN[job.agent] && stopped.status !== 'fenced')
        await chain(ctx, job, payload, { granted });
      return stopped;
    }
    const reason = await guards.runGuard(ctx, job, { noCall: Boolean(plan.noCall) });
    if (reason) return stop('skipped', reason);
    // ADR 0035: sin autorización para la IA real no se ejecuta. En cola queda pendiente; en línea se
    // cierra como omitido (reabrible) porque su entrada solo existe en esta solicitud.
    if (!plan.noCall && !provider.isAuthorized(ctx.initiator)) {
      if (EVENTS[job.triggerEvent]?.inline) return stop('skipped', 'AWAITING_AUTHORIZATION');
      return (await queue.park(job.id, job.leaseToken))
        ? { status: 'queued', skipReason: 'AWAITING_AUTHORIZATION' }
        : { status: 'fenced' };
    }
    // Antes de gastar: un trabajo desplazado no vuelve a llamar al modelo.
    if (!(await queue.holdsLease(job.id, job.leaseToken))) return { status: 'fenced' };
    const out = await handler.execute(ctx, payload, plan);
    const failed = out.status === 'provider_error';
    const closing = failed
      ? { status: 'failed', errorCode: safeErrorCode({ code: out.errorCode }) }
      : { status: 'succeeded' };
    // Resultado y cierre del trabajo en UNA transacción y con el cerco: si otro trabajador recuperó el
    // trabajo, nada de esto se escribe (el resultado desplazado se descarta, nunca queda vigente).
    const closed = await sequelize.transaction(async (transaction) => {
      if (handler.kind && out.interactionId) {
        const saved = await results.saveResult(
          ctx,
          job,
          out.interactionId,
          {
            status: resultStatus(out),
            mode: out.mode ?? 'none',
            resultKey: plan.subject.resultKey ?? 'current',
            inputHash: inputHash(plan.material),
          },
          transaction,
        );
        if (!saved) return null;
      }
      return queue.finish(
        job.id,
        { ...closing, runId: out.runId ?? null, interactionId: out.interactionId ?? null, ...fence },
        transaction,
      );
    });
    if (!closed) return { status: 'fenced' };
    if (failed) return { status: 'failed' };
    if (CHAIN[job.agent]) await chain(ctx, job, payload, { granted });
    return { status: 'succeeded' };
  } catch (error) {
    // Barrera final: si el proveedor rechazó por falta de autorización, el trabajo no se pierde.
    if (error?.code === 'AI_REAL_NOT_AUTHORIZED' && !EVENTS[job.triggerEvent]?.inline) {
      await queue.park(job.id, job.leaseToken).catch((problem) => logProblem(`${job.agent}/cierre`, problem));
      return { status: 'queued', skipReason: 'AWAITING_AUTHORIZATION', error };
    }
    const closing = classify(error);
    await closeSafely(job, closing, `${job.agent}/cierre`);
    return { status: closing.status, skipReason: closing.skipReason, error };
  }
}

/** DocumentCheck terminó: se crea el trabajo de ClaimAssistant. Un fallo aquí no afecta al padre. */
async function chain(ctx, parent, payload, { granted = false } = {}) {
  try {
    const child = await register(ctx, parent.triggerEvent, CHAIN[parent.agent], payload, { parentJobId: parent.id });
    // La autorización de la persona cubre la cadena que pidió.
    if (granted && child.outcome === 'queued') grants.add(child.job.id);
  } catch (error) {
    logProblem(`${parent.agent}/cadena`, error);
  }
}

let draining = false;
let rerun = false;
const scheduleDrain = () => {
  const handle = setImmediate(() => drain().catch((error) => logProblem('vaciado', error)));
  handle.unref?.();
};

// Reconciliación de la bandeja de eventos: acotada y con un intervalo mínimo entre pasadas del proceso.
const RECONCILE_EVERY_MS = 30_000;
let lastReconcile = 0;
async function reconcileNow(options) {
  lastReconcile = Date.now();
  return reconciler.reconcile({ register, registerAll }, options);
}
async function reconcileThrottled() {
  if (Date.now() - lastReconcile >= RECONCILE_EVERY_MS) await reconcileNow();
}

/** Recupera huérfanos (arrendamientos vencidos). Devuelve cuántos se recuperaron. */
async function recover() {
  const { recovered } = await queue.recover({ inlineEvents: INLINE_EVENTS });
  return recovered;
}

/**
 * Ejecuta, en serie, como máximo `max` trabajos en cola y termina. Una instancia por proceso; otro
 * proceso puede vaciar a la vez: SKIP LOCKED evita el doble reclamo.
 */
async function drain({ max = env.AGENT_JOBS_DRAIN_BATCH } = {}) {
  if (draining) {
    rerun = true; // un trabajo encolado durante el vaciado en curso no puede quedar sin ejecutar
    return 0;
  }
  draining = true;
  rerun = false;
  let done = 0;
  try {
    await recover();
    await reconcileThrottled();
    while (done < max) {
      const job = await queue.claim({ workerId: WORKER_ID, events: QUEUE_EVENTS, ...queueScope() });
      if (!job) break;
      await runClaimed(job);
      done += 1;
    }
    // Quedan trabajos (p. ej. la cadena de un trámite): una continuación acotada, nunca un bucle.
    if ((done === max || rerun) && (await queue.hasQueued(QUEUE_EVENTS, queueScope()))) scheduleDrain();
  } finally {
    draining = false;
  }
  return done;
}

/** Al arrancar el servidor: recupera huérfanos y retoma lo que esté en cola. */
async function bootstrap() {
  try {
    await recover();
    await reconcileNow();
    if (await queue.hasQueued(QUEUE_EVENTS, queueScope())) scheduleDrain();
  } catch (error) {
    logProblem('arranque', error);
  }
}

// ---------------------------------------------------------------------------------------------
// API pública
// ---------------------------------------------------------------------------------------------

/**
 * Emite un evento de negocio. NUNCA lanza: la operación de negocio ya está confirmada.
 * @returns {Promise<{ queued: number, skipped: string[] }>}
 */
async function emitSafely(ctx, event, payload = {}) {
  try {
    const def = EVENTS[event];
    if (!def) return { queued: 0, skipped: ['UNKNOWN_EVENT'] };
    ownerScope(ctx);
    if (def.mode === 'automatic' && !env.AGENT_JOBS_ENABLED) return { queued: 0, skipped: ['JOBS_DISABLED'] };
    // Un evento «en línea» emitido sin esperar el resultado se trata como encolado normal.
    const summary = await registerAll(ctx, event, payload, { safe: true });
    // Solo una solicitud explícita de una persona autoriza sus trabajos en cola.
    if (def.mode === 'explicit' && !def.inline && ctx.initiator === 'person')
      for (const entry of summary.registered) if (entry.outcome === 'queued') grants.add(entry.job.id);
    // Convertido por la vía directa: la bandeja deja de reclamarlo (si falla, el reconciliador lo cierra).
    if (!summary.skipped.includes('ERROR')) await outbox.markProcessed(ctx.userId, event, payload).catch(() => {});
    if (summary.queued > 0 && !def.inline) {
      if (env.AGENT_JOBS_INLINE) await drain();
      else scheduleDrain();
    }
    return { queued: summary.queued, skipped: summary.skipped };
  } catch (error) {
    logProblem(event, error);
    return { queued: 0, skipped: ['ERROR'] };
  }
}

/**
 * Acción explícita con el titular esperando: misma fila de trabajo y mismo manejador, ejecutada
 * dentro de la solicitud. Lanza AppError de negocio. `analysis` solo para el análisis de póliza.
 * @returns {Promise<{ views: object[], cached: boolean, analysis?: object }>}
 */
async function runInline(ctx, event, payload = {}) {
  const def = EVENTS[event];
  if (!def?.inline) throw new AppError(400, 'VALIDATION_ERROR', 'Evento no admitido');
  ownerScope(ctx);
  const views = [];
  let cached = true;
  let analysis;
  for (const agentId of def.agents) {
    const handler = handlers[agentId];
    const entry = await register(ctx, event, agentId, payload);
    if (entry.outcome === 'skipped') {
      cached = false;
      const problem = errorForSkip(entry.reason);
      if (problem) throw problem;
    } else if (entry.outcome === 'queued') {
      cached = false;
      // Reclamo por id: el vaciado de fondo nunca toma trabajos en línea (su entrada está en memoria).
      const claimed = await queue.claim({ workerId: WORKER_ID, events: [], id: entry.job.id });
      if (claimed) {
        const outcome = await runClaimed(claimed, { ctx, payload });
        if (outcome.error) throw outcome.error;
        if (outcome.status === 'fenced')
          throw new AppError(409, 'PROCESSING_IN_PROGRESS', 'El análisis lo está procesando otra solicitud');
        const problem = outcome.skipReason ? errorForSkip(outcome.skipReason) : null;
        if (problem) throw problem;
      }
    }
    if (agentId === 'policy_reader') analysis = await reader.getAnalysis(ctx, payload.policyId, payload.versionId);
    if (handler.kind) {
      const subject = entry.plan.subject;
      views.push(
        await view(
          ctx,
          { kind: handler.kind, subjectType: subject.type, subjectId: subject.id, subjectKey: subject.key },
          payload,
        ),
      );
    }
  }
  return { views, cached, ...(analysis && { analysis }) };
}

// ---------------------------------------------------------------------------------------------
// Lecturas: InsightView (sin llamar al modelo ni encolar nada)
// ---------------------------------------------------------------------------------------------

const SKIP_VIEW = Object.freeze({
  CONSENT_REQUIRED: ['waiting_user', 'CONSENT_REQUIRED'],
  CONSENT_REVOKED: ['waiting_user', 'CONSENT_REQUIRED'],
  NOT_CONFIRMED: ['waiting_user', 'NOT_CONFIRMED'],
  NO_SOURCES: ['waiting_user', 'NO_SOURCES'],
  NO_DATA: ['waiting_user', 'NO_DATA'],
  NO_REQUIREMENTS: ['waiting_user', 'NO_REQUIREMENTS'],
  TERMINAL_STATE: ['unavailable', 'TERMINAL_STATE'],
  QUOTA: ['unavailable', 'QUOTA'],
  AUTO_LIMIT: ['unavailable', 'QUOTA'],
  BUDGET: ['unavailable', 'BUDGET'],
  AI_DISABLED: ['unavailable', 'AI_DISABLED'],
  AWAITING_AUTHORIZATION: ['waiting_user', 'AWAITING_AUTHORIZATION'],
});
const NOT_REQUESTABLE = new Set([
  'NOT_CONFIRMED',
  'NO_SOURCES',
  'NO_DATA',
  'NO_REQUIREMENTS',
  'TERMINAL_STATE',
  'QUOTA',
  'BUDGET',
  'AI_DISABLED',
  'ATTEMPTS_EXCEEDED',
]);

const ACTIVE = new Set(['queued', 'running']);
// Pendiente por falta de autorización de la IA real: no está «en curso» ni se perdió.
const isParked = (job) => job?.status === 'queued' && job.skipReason === 'AWAITING_AUTHORIZATION';
// Pedirlo solo sirve si la acción de una persona puede ejecutarlo.
const canAsk = (status, reason) =>
  status !== 'queued' &&
  !NOT_REQUESTABLE.has(reason) &&
  (reason !== 'AWAITING_AUTHORIZATION' || provider.isAuthorized('person'));
const iso = (value) => (value ? new Date(value).toISOString() : null);

/** Plan local (sin modelo) para calcular `stale`. Si el sujeto ya no existe, no se puede decir. */
async function safePlan(ctx, handler, payload) {
  if (!payload) return null;
  try {
    return await handler.plan(ctx, payload);
  } catch {
    return null;
  }
}

function payloadFor(handler, { subjectId, policyId, extra }) {
  if (handler.subjectType === 'policy_version') return policyId ? { policyId, versionId: subjectId } : null;
  if (handler.subjectType === 'claim') return { claimId: subjectId };
  return extra ?? null;
}

/** Estado sin resultado: lo que dice el último trabajo, o el estado de la IA para el titular. */
async function statusWithoutResult(ctx, job) {
  if (isParked(job)) return { status: 'waiting_user', reason: 'AWAITING_AUTHORIZATION' };
  if (job && ACTIVE.has(job.status)) return { status: 'queued', reason: null };
  if (job?.status === 'failed')
    return { status: 'failed', reason: job.attempts >= job.maxAttempts ? 'ATTEMPTS_EXCEEDED' : 'PROVIDER_ERROR' };
  if (job?.status === 'skipped' && SKIP_VIEW[job.skipReason]) {
    const [status, reason] = SKIP_VIEW[job.skipReason];
    return { status, reason };
  }
  if (provider.mode() === 'disabled') return { status: 'unavailable', reason: 'AI_DISABLED' };
  if (!(await consent.getStatus(ctx)).granted) return { status: 'waiting_user', reason: 'CONSENT_REQUIRED' };
  return { status: 'not_started', reason: null };
}

/**
 * Último resultado vigente del sujeto como `InsightView`. NUNCA llama al modelo ni encola. `payload`
 * (opcional) permite calcular `stale` en finanzas y estimaciones, cuya entrada no se deduce del sujeto.
 */
async function view(
  ctx,
  { kind, subjectType, subjectId = null, subjectKey = '', payload: inner, skipStale = false },
  outer,
) {
  const payload = outer ?? inner;
  ownerScope(ctx);
  const agent = results.KIND_AGENT[kind];
  const handler = handlers[agent];
  if (!handler || handler.subjectType !== subjectType) throw new Error('Sujeto no admitido por el InsightView');
  const where = { agent, subjectType, subjectId, subjectKey };
  const [result, job] = await Promise.all([
    results.current(ctx, { ...where, resultKey: handler.resultKeyOf ? handler.resultKeyOf(subjectKey) : 'current' }),
    queue.latestForSubject({ userId: ctx.userId, ...where }),
  ]);
  const insight = {
    kind,
    status: 'not_started',
    reason: null,
    stale: false,
    generatedAt: null,
    mode: null,
    canRequest: true,
    data: null,
  };

  if (!result) {
    const { status, reason } = await statusWithoutResult(ctx, job);
    return { ...insight, status, reason, canRequest: canAsk(status, reason) };
  }

  // `skipStale`: lecturas agregadas que solo necesitan el estado; evita recalcular el plan por sujeto.
  const plan = skipStale
    ? null
    : await safePlan(ctx, handler, payloadFor(handler, { subjectId, policyId: result.policyId, extra: payload }));
  const stored = await results.readStored(ctx, result);
  const stale = plan
    ? inputHash(plan.material) !== result.inputHash || result.agentVersion !== getAgent(agent).version
    : false;
  let status = 'ready';
  let reason = null;
  const newer = job && new Date(job.createdAt) >= new Date(result.createdAt);
  if (result.status === 'provider_error' || (newer && job.status === 'failed')) {
    status = 'failed';
    reason = newer && job.attempts >= job.maxAttempts ? 'ATTEMPTS_EXCEEDED' : 'PROVIDER_ERROR';
  } else if (newer && isParked(job)) {
    status = 'waiting_user';
    reason = 'AWAITING_AUTHORIZATION';
  } else if (newer && ACTIVE.has(job.status)) status = 'queued';
  return {
    ...insight,
    status,
    reason,
    stale,
    generatedAt: iso(result.createdAt),
    mode: result.mode,
    canRequest: canAsk(status, reason),
    data: results.toData(kind, stored, { claim: plan?.context?.claim }),
  };
}

/**
 * ¿El trámite ya tiene un análisis en cola/ejecución o iniciado hace menos de `seconds`? Agrupa las
 * alternancias de requisitos para no reencolar DocumentCheck/ClaimAssistant en cada clic.
 */
async function hasRecentClaimAnalysis(ctx, claimId, seconds = 60) {
  ownerScope(ctx);
  const job = await queue.latestForSubject({
    userId: ctx.userId,
    agent: 'document_check',
    subjectType: 'claim',
    subjectId: claimId,
    subjectKey: '',
  });
  if (!job) return false;
  if (ACTIVE.has(job.status)) return true;
  return Date.now() - new Date(job.createdAt).getTime() < seconds * 1000;
}

const views = (ctx, subjects) => Promise.all(subjects.map((subject) => view(ctx, subject, subject.payload)));

/**
 * Revocación de consentimiento: los trabajos en cola del titular pasan a skipped/CONSENT_REVOKED.
 * Uno ya en ejecución se detiene en la revalidación previa a cada decisión del motor.
 */
const cancelForUser = async (userId, transaction) => {
  await outbox.cancelPendingForUser(userId, transaction);
  return queue.cancelQueuedForUser(userId, transaction);
};

/** RF-17: baja de cuenta. */
const eraseOwn = async (userId, transaction) => {
  await outbox.eraseOwn(userId, transaction);
  return queue.eraseOwn(userId, transaction);
};

module.exports = {
  KNOWN_ERROR_CODES,
  bootstrap,
  cancelForUser,
  drain,
  emitSafely,
  eraseOwn,
  hasRecentClaimAnalysis,
  reconcile: reconcileNow,
  recover,
  runClaimed,
  runInline,
  view,
  views,
};
