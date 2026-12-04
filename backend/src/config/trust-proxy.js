// Política explícita de 'trust proxy' de Express (ADR 0020). Falla de forma segura:
//   'false' (predeterminado) | entero de saltos 0-3 | lista de IP/CIDR separada por comas.
// Nunca se pasa `true` a Express (confiaría en cualquier X-Forwarded-For).
// 'true' (cualquier combinación de mayúsculas, con o sin espacios) es ambiguo y se rechaza en
// TODOS los entornos: hay que declarar los saltos o la lista de proxies de forma explícita.
const net = require('node:net');

function isIpOrCidr(value) {
  const [ip, prefix, extra] = value.split('/');
  const version = net.isIP(ip);
  if (version === 0 || extra !== undefined) return false;
  if (prefix === undefined) return true;
  if (!/^\d{1,3}$/.test(prefix)) return false;
  // Prefijo 0 (0.0.0.0/0, ::/0) equivale a `true`: confiaría en cualquier X-Forwarded-For.
  const bits = Number(prefix);
  return bits >= 1 && bits <= (version === 4 ? 32 : 128);
}

/**
 * @param {string | undefined} raw valor de TRUST_PROXY
 * (Un segundo argumento heredado, APP_ENV, se ignora: la política es igual en todos los entornos.)
 * @returns {{ value: false | number | string[], problem?: string }}
 */
function parseTrustProxy(raw) {
  const text = (raw ?? '').trim();
  if (text === '' || text === 'false') return { value: false };
  if (text.toLowerCase() === 'true') {
    return { value: false, problem: "TRUST_PROXY='true' es ambiguo: use un entero 0-3 o una lista de IP/CIDR" };
  }
  if (/^\d+$/.test(text)) {
    const hops = Number(text);
    if (hops > 3) return { value: false, problem: 'TRUST_PROXY admite como máximo 3 saltos' };
    return { value: hops === 0 ? false : hops };
  }
  const list = text.split(',').map((item) => item.trim());
  if (list.every((item) => item !== '' && isIpOrCidr(item))) return { value: list };
  return { value: false, problem: "TRUST_PROXY debe ser 'false', un entero 0-3 o una lista de IP/CIDR" };
}

module.exports = { isIpOrCidr, parseTrustProxy };
