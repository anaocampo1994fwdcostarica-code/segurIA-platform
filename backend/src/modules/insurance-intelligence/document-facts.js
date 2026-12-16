// Datos que la pantalla toma del documento al consultar: portada de la póliza y columnas de sus
// tablas. Lectura local y determinista (sin modelo); nada se guarda ni se infiere.
const { readClauses } = require('./deterministic-reader');
const { stripAccents } = require('./text-safety');

const plain = (value) => stripAccents(String(value).toLowerCase()).replace(/\s+/g, ' ').trim();
const flat = (value) => String(value).replace(/\s+/g, ' ').trim();

const LABELS = {
  insurer: /^(aseguradora|compania aseguradora|entidad aseguradora)$/,
  product: /^(producto|plan|nombre del producto|producto contratado)$/,
  policyNumber: /^(numero de poliza|no\.? de poliza|poliza (n\.?|no\.?|numero))$/,
  validity: /^(vigencia|periodo de vigencia|vigencia de la poliza)$/,
  premium: /^(prima( anual| mensual)?|monto de la prima)$/,
};
// «ASEGURADORA EJEMPLO, S. A.» como línea propia de la portada.
const INSURER_LINE = /^(aseguradora|seguros)\b.{2,80}\bs\.? ?a\.?$/;

// Un encabezado de tabla o la definición de un glosario no son el dato.
const NOT_A_VALUE =
  /^((detalle|valor|prima|descripcion|datos?)$|(es|significa|se refiere|la entidad|la persona|persona)\b)/;
const STARTS_ENTRY = /\t|^[^:\t]{3,40}:\s/;

/** Líneas de un bloque, uniendo a cada dato las que solo continúan su valor. */
function entries(block) {
  const list = [];
  for (const line of block.split('\n')) {
    if (!list.length || STARTS_ENTRY.test(line)) list.push(line);
    else list[list.length - 1] += ` ${line}`;
  }
  return list;
}

/** «Etiqueta ⇥ valor» o «Etiqueta: valor». */
function pair(entry) {
  const cells = entry.split('\t').map(flat).filter(Boolean);
  if (cells.length === 2) return cells;
  const match = /^([^:]{3,40}):\s+(.+)$/.exec(flat(entry));
  return cells.length === 1 && match ? [match[1], match[2]] : null;
}

/** El número se muestra enmascarado, como en el resto de la plataforma. */
const mask = (value) => `••••${value.replace(/[^\p{L}\p{N}]/gu, '').slice(-4)}`;

/** Solo las dos primeras páginas (allí van las condiciones particulares); manda la portada. */
function scanFront(pages) {
  const found = { insurer: null, product: null, policyNumber: null, validity: null, premium: null };
  const dates = {};
  const put = (key, value, pageNumber) => {
    if (!NOT_A_VALUE.test(plain(value))) found[key] ??= { value: value.slice(0, 200), pageNumber };
  };
  for (const { pageNumber, text } of pages.filter((page) => page.pageNumber <= 2)) {
    for (const entry of text.split(/\n[ \t]*\n/).flatMap(entries)) {
      const labelled = pair(entry);
      if (!labelled) continue;
      const label = plain(labelled[0]);
      for (const [key, pattern] of Object.entries(LABELS))
        if (pattern.test(label)) put(key, flat(labelled[1]), pageNumber);
      const bound = /^(inicio|finalizacion)( de( la)? vigencia)?$/.exec(label)?.[1];
      const date = bound && /\d{2}\/\d{2}\/\d{4}/.exec(labelled[1])?.[0];
      if (date) dates[bound === 'inicio' ? 'start' : 'end'] ??= { value: date, pageNumber };
    }
    for (const line of text.split('\n'))
      if (!line.includes('\t') && INSURER_LINE.test(plain(line))) put('insurer', flat(line), pageNumber);
  }
  // Sin línea de «Vigencia», las fechas de inicio y finalización de la carátula la forman.
  if (!found.validity && dates.start)
    found.validity = {
      value: dates.end ? `Del ${dates.start.value} al ${dates.end.value}` : `Desde el ${dates.start.value}`,
      pageNumber: dates.start.pageNumber,
    };
  return { found, dates };
}
const frontFacts = (pages) => scanFront(pages).found;

/** Número escrito en la portada, o null. Sin enmascarar: solo para mostrar su final o cifrarlo. */
const writtenNumber = (value) => value?.split(' ').find((word) => /\d/.test(word)) ?? null;
const writtenPolicyNumber = (pages) => writtenNumber(frontFacts(pages).policyNumber?.value);

const MONTHS = Object.fromEntries(
  [
    'enero',
    'febrero',
    'marzo',
    'abril',
    'mayo',
    'junio',
    'julio',
    'agosto',
    'septiembre',
    'octubre',
    'noviembre',
    'diciembre',
  ].map((name, index) => [name, index + 1]),
);
MONTHS.setiembre = 9;
/** «01/02/2026» o «1 de febrero de 2026» a AAAA-MM-DD; null si no es una fecha real con año. */
function isoDate(text) {
  const numeric = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(text);
  const named = /(\d{1,2}) de (\p{L}+) de (\d{4})/u.exec(plain(text));
  const parts = numeric
    ? [numeric[3], numeric[2], numeric[1]]
    : named && MONTHS[named[2]]
      ? [named[3], MONTHS[named[2]], named[1]]
      : null;
  if (!parts) return null;
  const [year, month, day] = parts.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const real = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return real ? date.toISOString().slice(0, 10) : null;
}

/**
 * Inicio y fin de la vigencia con fecha completa (día, mes y año), o null. Sin año o con una
 * fecha imposible no se infiere nada: la póliza conserva lo que tenga registrado.
 */
function writtenValidity(pages) {
  const { found, dates } = scanFront(pages);
  const range = /^del? (.+?) al? (.+)$/.exec(plain(found.validity?.value ?? '').replace(/^desde el /, 'del '));
  const startDate = isoDate(dates.start?.value ?? range?.[1] ?? '');
  const endDate = isoDate(dates.end?.value ?? range?.[2] ?? '');
  return startDate && endDate && startDate <= endDate ? { startDate, endDate } : null;
}

/** Datos de la portada para mostrar, con el número enmascarado. */
function policyData(pages, { policyNumber } = {}) {
  const found = frontFacts(pages);
  if (found.policyNumber) {
    // Las páginas llegan minimizadas: si el número ya venía registrado, se usa ese.
    const written = found.policyNumber.value;
    const known = written.includes('[PÓLIZA]') ? policyNumber : writtenNumber(written);
    found.policyNumber = known ? { ...found.policyNumber, value: mask(known) } : null;
  }
  return found;
}

const key = (clause) => `${clause.pageNumber}:${plain(clause.quote)}`;

/** Columnas de cada fila de tabla, indexadas por página y cita. */
function tableRows(pages) {
  const rows = new Map();
  for (const clause of readClauses(pages, { rows: true })) if (clause.row) rows.set(key(clause), clause.row);
  return (clause) => rows.get(key(clause)) ?? null;
}

module.exports = { policyData, tableRows, writtenPolicyNumber, writtenValidity };
