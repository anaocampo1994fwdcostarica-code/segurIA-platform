// Comprueba si PostgreSQL responde, con un tiempo límite.
// Nunca devuelve el error interno: solo true o false.
// Las peticiones simultáneas comparten UNA sola comprobación en curso, para que
// sondeos repetidos a /api/ready no saturen el pool de conexiones.
const sequelize = require('./connection');

const READINESS_TIMEOUT_MS = 3_000;

let inflight = null;

function runCheck(timeoutMs) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(false), timeoutMs);
  });
  const query = sequelize
    .query('SELECT 1')
    .then(() => true)
    .catch(() => false);
  return Promise.race([query, timeout]).finally(() => clearTimeout(timer));
}

function isDatabaseReady(timeoutMs = READINESS_TIMEOUT_MS) {
  if (!inflight) {
    inflight = runCheck(timeoutMs).finally(() => {
      inflight = null;
    });
  }
  return inflight;
}

module.exports = { isDatabaseReady };
