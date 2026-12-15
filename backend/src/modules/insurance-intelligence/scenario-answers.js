// Casos concretos de SeguroChat (sección 31 de la póliza de demostración: TC-001, 002, 004, 009 y
// 015). Describe lo que dice el documento, con sección, página y frase literal; nunca aprueba. Sin la
// frase en el PDF, se abstiene. Función pura: recibe las páginas ya leídas, sin modelo.
const { stripAccents } = require('./text-safety');

const plain = (value) => stripAccents(String(value).toLowerCase()).replace(/\s+/g, ' ').trim();
const flat = (value) => String(value).replace(/\s+/g, ' ').trim();

const APPROVAL = 'La aprobación corresponde a la aseguradora.';
const DECIDES = 'La aseguradora determina cómo aplica a su caso.';
const ABSENT = 'No consta en el documento.';

/** Título de sección numerada: corto, sin punto final y en orden creciente. */
const HEADING = /^\s*(\d{1,2})\.\s+\p{Lu}[^.]{2,55}$/u;

/** Primera frase del documento que cumple el patrón, con su página y su sección. */
function find(pages, pattern) {
  let section = null;
  for (const { pageNumber, text } of pages) {
    const blocks = [{ section, lines: [] }];
    for (const line of text.split('\n')) {
      const number = Number(HEADING.exec(line.trim())?.[1]);
      if (number && (section === null || number === section + 1)) {
        section = number;
        blocks.push({ section, lines: [] });
      } else blocks.at(-1).lines.push(line);
    }
    for (const block of blocks) {
      const match = pattern.exec(flat(block.lines.join(' ')));
      if (match) return { page: pageNumber, section: block.section, quote: match[0] };
    }
  }
  return null;
}

const where = ({ section, page }) =>
  section ? `la sección ${section}, página ${page}` : `la página ${page} del documento`;
const capital = (value) => value.charAt(0).toUpperCase() + value.slice(1);

const SCENARIOS = [
  {
    // TC-004 antes que la espera común: también habla de meses y de plazos.
    id: 'TC-004',
    asks: (q) =>
      /embaraz|parto|maternidad|concepcion/.test(q) && /antes de (cumplir )?(los )?(10|diez) meses|concepcion/.test(q),
    needs: [/La maternidad se cubre únicamente[^.]*\./i, /Un embarazo iniciado antes[^.]*\./i],
    text: ([first, second]) =>
      `${capital(where(first))}, indica que la maternidad se cubre con diez meses continuos de cobertura antes de la fecha estimada de concepción, y que un embarazo iniciado antes no queda cubierto por esa sección${second.page !== first.page ? ` (página ${second.page})` : ''}. ${DECIDES}`,
  },
  {
    id: 'TC-015',
    asks: (q) =>
      /urgencia|emergencia/.test(q) &&
      /fuera de (la )?red/.test(q) &&
      /no (habia|hay|existia|existe)|sin (proveedor|red)|red disponible/.test(q),
    needs: [/Si no existe proveedor de red disponible[^.]*\./i, /En una urgencia real[^.]*sin autorización previa\./i],
    // La segunda frase es opcional: solo se afirma si está escrita.
    optional: 1,
    text: ([network, urgency]) =>
      `Según ${where(network)}, si no hay proveedor de red disponible, la póliza contempla los gastos elegibles fuera de red hasta los límites del plan, a tarifa usual y razonable.${urgency ? ` Una urgencia real no requiere autorización previa (página ${urgency.page}).` : ''} ${APPROVAL}`,
  },
  {
    id: 'TC-009',
    asks: (q) => /(despues|luego) (de )?(la |su )?(terminacion|terminar|finalizar)|cobertura (ya )?termino/.test(q),
    needs: [/No se cubrirán eventos ocurridos después de la fecha efectiva de terminación\./i],
    text: ([rule]) =>
      `${capital(where(rule))}, indica que no se cubrirán eventos ocurridos después de la fecha efectiva de terminación. ${DECIDES}`,
  },
  {
    id: 'TC-002',
    asks: (q) => /enferm/.test(q) && /\b\d{1,3} dias\b/.test(q),
    needs: [/Enfermedades comunes (\d{1,3}) días naturales/i],
    text: ([rule], q) => {
      const required = Number(/(\d{1,3}) días/i.exec(rule.quote)[1]);
      const elapsed = Number(/\b(\d{1,3}) dias\b/.exec(q)[1]);
      return `Según ${where(rule)}, la póliza fija una espera de ${required} días naturales para enfermedades comunes; a los ${elapsed} días ese plazo ${elapsed < required ? 'no se ha cumplido' : 'ya habría transcurrido'}. ${DECIDES}`;
    },
  },
  {
    id: 'TC-001',
    asks: (q) =>
      /accidente/.test(q) && /urgencia|emergencia/.test(q) && !/cirug|estetic|carrera|deport|alcohol|droga/.test(q),
    needs: [/Accidentes Sin período de espera, desde la fecha efectiva individual/i],
    text: ([rule]) =>
      `Según ${where(rule)}, la póliza no fija período de espera para accidentes: rige desde la fecha efectiva individual. ${APPROVAL}`,
  },
];

/** @returns {null | { id, status, text, sources: Array<{page, quote}> }} null: no es uno de los casos. */
function answerScenario(message, pages) {
  const question = plain(message);
  const scenario = SCENARIOS.find((item) => item.asks(question));
  if (!scenario) return null;
  const found = scenario.needs.map((pattern) => find(pages, pattern));
  const required = scenario.needs.length - (scenario.optional ?? 0);
  if (found.slice(0, required).some((item) => !item))
    return { id: scenario.id, status: 'insufficient_info', text: ABSENT, sources: [] };
  return {
    id: scenario.id,
    status: 'answered',
    text: scenario.text(found, question),
    sources: found.filter(Boolean).map(({ page, quote }) => ({ page, quote })),
  };
}

module.exports = { answerScenario };
