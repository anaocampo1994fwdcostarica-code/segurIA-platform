/** Condiciones previas del modo real, antes de leer claves o conectar. Devuelve el motivo o null. */
function checkLiveRequest(environment, maxUsd, authorizedMaxUsd) {
  if (environment.EVAL_LIVE_AUTHORIZED !== 'si')
    return 'El modo real requiere EVAL_LIVE_AUTHORIZED=si (autorización expresa).';
  if (environment.CI) return 'El modo real no se ejecuta en CI.';
  const max = Number(maxUsd);
  if (!(max > 0 && max <= authorizedMaxUsd)) return `Indique --max-usd entre 0 y ${authorizedMaxUsd}.`;
  return null;
}

module.exports = { checkLiveRequest };
