// Estructura interpretada de una póliza (beneficios, redes, montos, exclusiones, requisitos y
// esperas). Se calcula una vez al analizar, se guarda cifrada en el resultado de la lectura y es la
// fuente única de Mis beneficios, Estimar costos, Preanálisis, Mis reembolsos y SeguroChat.
// Solo conserva datos con su cita literal verificada; nunca las páginas completas (ADR 0021).
const { readClauses } = require('./deterministic-reader');
const { buildBenefitOverview } = require('./benefit-overview');
const { readCostParameters, readNetworkRows } = require('./cost-parameters');
const { quoteMatches, stripAccents } = require('./text-safety');

const SCHEMA = 'policy-facts.v2';

const plain = (value) => stripAccents(String(value).toLowerCase()).replace(/\s+/g, ' ').trim();
const flat = (value) => String(value).replace(/\s+/g, ' ').trim();

const paragraphs = (pages) =>
  pages.flatMap(({ pageNumber, text }) =>
    text
      .split(/\n[ \t]*\n/)
      .filter((block) => block.trim())
      .map((block) => ({ pageNumber, text, quote: flat(block), cells: block.split('\t').map(flat) })),
  );

const note = ({ pageNumber, quote, cells }) => ({ pageNumber, quote, cells });

/** Glosario en tabla «Término ⇥ Definición»: filas que siguen a ese encabezado hasta el primer párrafo. */
function tableDefinitions(all) {
  const header = all.findIndex((item) => item.cells.length === 2 && /^definicion/.test(plain(item.cells[1])));
  if (header < 0) return [];
  const found = [];
  for (const item of all.slice(header + 1)) {
    // Los encabezados repetidos de página no cierran la tabla; el título siguiente sí.
    if (/^\d{1,2}\. \S/.test(item.quote)) break;
    if (item.cells.length === 2) found.push({ ...note(item), term: item.cells[0], definition: item.cells[1] });
  }
  return found;
}

/**
 * Regla de autorización previa: «…antes de X, Y» o «Requieren autorización previa: X, Y.».
 * El punto de «₡300.000» no cierra la lista.
 */
function authorizationRule(clauses) {
  for (const clause of clauses) {
    if (clause.clauseType !== 'requirement') continue;
    const text = flat(clause.quote);
    const list =
      /autorizaci[oó]n previa[^.]*?antes de (.+?)\.(?:\s|$)/i.exec(text)?.[1] ??
      /requieren autorizaci[oó]n previa:\s*(.+?)\.(?:\s|$)/i.exec(text)?.[1];
    if (list) return { clause, list };
  }
  return null;
}

const capital = (value) => value.charAt(0).toUpperCase() + value.slice(1);

/** Documentos del reembolso: lista numerada o enumeración en prosa («deberá presentar a, b y c»). */
function claimDocuments(clauses) {
  const own = clauses.filter(
    (clause) => clause.clauseType === 'requirement' && /reclam|reembolso/i.test(clause.sectionRef ?? ''),
  );
  const item = (clause, title) => ({ title, pageNumber: clause.pageNumber, quote: clause.quote, clause });
  const numbered = own
    .filter((clause) => /^\d+\.\d+\s/.test(clause.quote))
    .map((clause) => item(clause, flat(clause.quote.replace(/^\d+\.\d+\s+/, '')).replace(/\.$/, '')));
  if (numbered.length) return numbered;
  for (const clause of own) {
    const list = /deber[aá] presentar (.+?)\.(?:\s|$)/i.exec(flat(clause.quote))?.[1];
    if (list?.includes(','))
      return list
        .split(/,| y (?=epicrisis|resultados|recetas)/)
        .map((part) => part.trim().replace(/^(el|la|los|las) /i, ''))
        .filter(Boolean)
        .map((title) => item(clause, capital(title)));
  }
  return [];
}

/** Datos que no son cláusulas: definiciones, nombre de la red y contactos de la aseguradora. */
function readNotes(pages) {
  const all = paragraphs(pages).filter((item) => quoteMatches(item.text, item.quote));
  // Solo las páginas del glosario: «Cobertura: …» en otra sección no es una definición.
  const glossary = new Set(
    all.filter((item) => /definiciones|glosario/.test(plain(item.quote))).map((i) => i.pageNumber),
  );
  const definitions = all
    .filter((item) => glossary.has(item.pageNumber) && item.cells.length === 1)
    .map((item) => ({ ...note(item), term: /^([^:.\d][^:.]{2,60}):\s/.exec(item.quote)?.[1] }))
    .filter((item) => item.term);
  const find = (pattern) => {
    const found = all.find((item) => item.cells.length > 1 && pattern.test(plain(item.quote)));
    return found ? note(found) : null;
  };
  return {
    definitions: [...definitions, ...tableDefinitions(all)],
    network: find(/^red de proveedores/) ?? find(/^red red /),
    contacts: [/^linea de atencion/, /^centro de servicio/, /^sitio web/, /^portal/, /^horario/, /^oficinas/]
      .map(find)
      .filter(Boolean),
  };
}

function extractFacts(pages, version = {}) {
  const text = new Map(pages.map((page) => [page.pageNumber, page.text]));
  const verified = (page, quote) => quoteMatches(text.get(page) ?? '', quote);
  return {
    schema: SCHEMA,
    readable: pages.some((page) => page.text.trim()),
    overview: buildBenefitOverview(pages, version),
    costs: readCostParameters(pages, version),
    clauses: readClauses(pages, { rows: true }).filter((item) => verified(item.pageNumber, item.quote)),
    networkRows: readNetworkRows(pages)
      .filter((row) => verified(row.page, row.quote))
      .map(({ label, inside, outside, page, quote }) => ({ label, inside, outside, page, quote })),
    notes: readNotes(pages),
  };
}

module.exports = { SCHEMA, authorizationRule, claimDocuments, extractFacts };
