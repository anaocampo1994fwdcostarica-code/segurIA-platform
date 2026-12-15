// ADR 0035: tope TOTAL de gasto real entre procesos y bases distintas. La base de cada entorno solo ve
// su propio consumo, así que la reserva se anota además en un archivo local de solo anexado, bajo un
// bloqueo exclusivo. Falla cerrado: sin línea base, ilegible o bloqueado, no se llama al proveedor.
// Alcance: procesos de UN equipo que apunten al mismo archivo. Una fuente central queda propuesta.
const fs = require('node:fs');

const LOCK_WAIT_MS = 3_000;
const LOCK_RETRY_MS = 25;

const problem = (message) => Object.assign(new Error(message), { code: 'LEDGER_UNAVAILABLE' });
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Bloqueo exclusivo por creación atómica. Un bloqueo huérfano no se rompe solo: lo revisa una persona. */
async function withLock(file, work) {
  const lock = `${file}.lock`;
  const deadline = Date.now() + LOCK_WAIT_MS;
  let handle;
  for (;;) {
    try {
      handle = fs.openSync(lock, 'wx', 0o600);
      break;
    } catch (error) {
      // En Windows un archivo que otro proceso está borrando responde EPERM.
      if (!['EEXIST', 'EPERM'].includes(error.code)) throw problem('No se pudo bloquear el libro de gasto');
      if (Date.now() >= deadline) throw problem('El libro de gasto está bloqueado');
      await wait(LOCK_RETRY_MS);
    }
  }
  try {
    return work();
  } finally {
    fs.closeSync(handle);
    fs.unlinkSync(lock);
  }
}

const nano = (value) => {
  if (typeof value !== 'string' || !/^\d{1,18}$/.test(value)) throw problem('El libro de gasto no es legible');
  return BigInt(value);
};

/** Total comprometido: línea base más cada reserva (por su liquidación, o completa si no la tiene). */
function read(file) {
  let lines;
  try {
    lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
  } catch {
    throw problem('Falta el libro de gasto (npm run ai:ledger -- init)');
  }
  let baseline = null;
  const reservations = new Map();
  for (const line of lines) {
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      throw problem('El libro de gasto no es legible');
    }
    if (entry.t === 'baseline' && baseline === null) baseline = nano(entry.nano);
    else if (entry.t === 'reserve') reservations.set(entry.id, nano(entry.nano));
    else if (entry.t === 'settle' && reservations.has(entry.id)) reservations.set(entry.id, nano(entry.nano));
    else throw problem('El libro de gasto no es legible');
  }
  if (baseline === null) throw problem('El libro de gasto no tiene línea base');
  return {
    baselineNano: baseline,
    totalNano: [...reservations.values()].reduce((sum, value) => sum + value, baseline),
  };
}

const append = (file, entry) =>
  fs.appendFileSync(file, `${JSON.stringify({ ...entry, at: new Date().toISOString() })}\n`, { flush: true });

/** Anota la reserva si cabe bajo el tope. Devuelve false cuando no cabe. */
const reserve = (file, { id, amountNano, capNano, database }) =>
  withLock(file, () => {
    if (read(file).totalNano + amountNano > capNano) return false;
    append(file, { t: 'reserve', id, nano: amountNano.toString(), db: database });
    return true;
  });

const settle = (file, { id, chargedNano }) =>
  withLock(file, () => append(file, { t: 'settle', id, nano: chargedNano.toString() }));

/** Crea el libro con el gasto ya realizado. Nunca sobrescribe uno existente. */
function init(file, { baselineNano, note }) {
  const entry = { t: 'baseline', nano: baselineNano.toString(), note, at: new Date().toISOString() };
  fs.writeFileSync(file, `${JSON.stringify(entry)}\n`, { flag: 'wx', mode: 0o600 });
}

module.exports = { init, read, reserve, settle };
