// Lector determinista (sin modelo): secciones, filas de tabla e ítems numerados del texto con
// disposición que entrega document-storage (tabulador = celda, línea en blanco = fila o párrafo).
// Cada cláusula conserva como cita el texto literal del documento y su página.
const { dehyphenate, numbersIn, stripAccents } = require('./text-safety');

const MAX_CLAUSES = 80;
const MIN_QUOTE = 12;
const VERSION = 'deterministic-reader.v3';

const plain = (value) => stripAccents(String(value).toLowerCase()).replace(/\s+/g, ' ').trim();
const flat = (value) => String(value).replace(/\s+/g, ' ').trim();
const joinLine = (left, right) =>
  left.endsWith('-') && /\p{L}$/u.test(left.slice(0, -1)) && /^\p{Ll}/u.test(right)
    ? `${left.slice(0, -1)}${right}`
    : `${left} ${right}`;

// El orden importa: «Resumen de condiciones económicas» es económico, no una lista de coberturas.
const SECTIONS = [
  ['exclusion', /exclusion|no se cubre|no cubre/],
  ['waiting_period', /(periodos?|plazos?) de (espera|carencia)/],
  ['skip', /definicion|glosario|terminologia|ejemplo|contacto|terminacion/],
  [
    'economic',
    /resumen|datos clave|condiciones (particulares|economicas)|suma maxima|sumas aseguradas|participacion del asegurado|limites? asegurados?|montos? asegurados?|deducible|coaseguro|copago/,
  ],
  [
    'requirement',
    /obligacion|requisito|reclamo|reclamacion|reembolso|autorizacion|procedimiento|como (usar|utilizar|presentar)/,
  ],
  ['coverage', /beneficio|cobertura/],
];
const SUMMARY_SECTION = /resumen (para|del) |datos clave/;

// Formato de una línea «TIPO: texto», válido en cualquier sección.
const LABELS = [
  ['coverage', /^cobertura *:/],
  ['exclusion', /^exclusion *:/],
  ['deductible', /^deducible *:/],
  ['copay', /^(copago|coaseguro) *:/],
  ['limit', /^limite *:/],
  ['requirement', /^requisito *:/],
  ['waiting_period', /^(periodo|plazo) de (espera|carencia) *:/],
];

// Concepto de una fila en una tabla económica; las demás filas (número, producto, prima) se omiten.
const CONCEPTS = [
  ['coverage', /^(beneficio|cobertura|servicio)/],
  ['deductible', /^deducible/],
  ['copay', /coaseguro|copago/],
  ['limit', /suma (maxima|asegurada)|^limite|^maximo|^tope/],
  ['requirement', /periodo de gracia|^plazo|autorizacion|^aviso/],
];

const ITEM = /^(\d{1,2}\.\d{1,2}\.?|\d{1,2}[.)]|[a-z]\)|•|-)\s+/;
const HEADING = /^(\d{1,2})\.\s+\p{Lu}/u;
// «Sección III. Exclusiones», «Artículo 9: Coberturas».
const NAMED_HEADING = /^(seccion|articulo|capitulo) +[\divxl]+\b/;
const BARE_HEADING =
  /^(exclusiones|coberturas|beneficios|periodos? de (espera|carencia)|requisitos|obligaciones|procedimiento de reclamo|glosario|definiciones)\b[^.:]*:?$/;
const TABLE_HEADER = /^(concepto|beneficio|cobertura|dato clave|servicio|descripcion)s?$/;
const TABLE_ROW_START =
  /^(?:suma maxima|limite|tope|deducible|coaseguro|copago|periodo de espera|plazo de espera|requisito|aviso)\b/i;
const MONEY = /(₡|CRC|US\$|USD)\s?(\d{1,3}(?:[\s.]\d{3})+|\d+)(?!\d)/g;

function moneyIn(text) {
  const found = [...text.matchAll(MONEY)].map(([, symbol, digits]) => ({
    amount: Number(digits.replace(/[\s.]/g, '')),
    currency: symbol === '₡' || symbol === 'CRC' ? 'CRC' : 'USD',
  }));
  // Con varias cifras no se elige una: quedan todas en la cita.
  return found.length === 1 ? found[0] : { amount: null, currency: null };
}

const sectionOf = (lower) => SECTIONS.find(([, pattern]) => pattern.test(lower))?.[0] ?? null;

/**
 * ¿La línea abre una sección? Una lista «1. Guerra» dentro de la sección 8 no la abre: un número
 * de sección avanza respecto del anterior.
 */
function headingOf(line, lastNumber) {
  if (line.includes('\t') || line.length >= 140 || /[.;,]$/.test(line.trim())) return null;
  const lower = plain(line);
  if (NAMED_HEADING.test(lower)) return { section: sectionOf(lower) ?? 'skip', number: lastNumber };
  if (BARE_HEADING.test(lower)) return { section: sectionOf(lower) ?? 'skip', number: lastNumber };
  const numbered = HEADING.exec(line.trim());
  if (!numbered) return null;
  const number = Number(numbered[1]);
  const section = sectionOf(lower);
  if (lastNumber !== null && number <= lastNumber) return null;
  if (section) return { section, number };
  // Un encabezado desconocido no hereda la sección anterior; un ítem suelto sí.
  return lastNumber === null || number === lastNumber + 1 ? { section: 'skip', number } : null;
}

/** Bloques de una página; ítems y encabezados se separan aunque vengan seguidos. */
function blocksOf(text) {
  return text.split(/\n[ \t]*\n/).flatMap((block) => {
    const parts = [];
    let current = '';
    const flush = () => {
      if (current.trim()) parts.push(current.trim());
      current = '';
    };
    const lines = block
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    for (let index = 0; index < lines.length; index += 1) {
      const trimmed = lines[index];
      if (!trimmed) continue;
      const startsHeading = headingOf(trimmed, null) !== null;
      const startsItem = ITEM.test(trimmed);
      if (startsHeading || startsItem) {
        flush();
        current = trimmed;
      } else if (trimmed.includes('\t')) {
        if (current && headingOf(current, null)) flush();
        if (current && !current.includes('\t')) current = joinLine(current, trimmed);
        else if (current) {
          const previousCells = current.split('\t');
          const nextCells = trimmed.split('\t');
          const lastCell = previousCells.length - 1;
          const continuation =
            /^[\p{Ll}(]/u.test(nextCells[0].trim()) ||
            /(?:\(|\b(?:de|del|con|para|por|a|el|la|los|las|y|que|hasta|desde|seg[uú]n))\s*$/i.test(
              previousCells[lastCell],
            );
          if (continuation) {
            // PDF.js puede dar una fila tabular en varias líneas: el primer fragmento completa
            // la última celda abierta y las celdas siguientes pertenecen a las columnas restantes.
            previousCells[lastCell] = joinLine(previousCells[lastCell], nextCells[0]);
            current = [...previousCells, ...nextCells.slice(1)].join('\t');
          } else {
            flush();
            current = trimmed;
          }
        } else current = trimmed;
      } else if (current) {
        const cells = current.split('\t');
        const header = cells.length > 1 && TABLE_HEADER.test(plain(cells[0])) && !/\d/.test(current);
        if (headingOf(current, null)) {
          flush();
          current = trimmed;
        } else if (TABLE_ROW_START.test(plain(trimmed)) && /^\p{Lu}/u.test(trimmed)) {
          // «coaseguro)» o «deducible.» en minúscula continúan la frase: no abren una fila.
          flush();
          current = trimmed;
        } else if (header) {
          current = joinLine(current, trimmed);
        } else if (current.includes('\t')) {
          // Dentro de un bloque PDF, un renglón sin tabulación continúa la última celda;
          // las filas nuevas ya vienen separadas por un espacio en blanco.
          current = joinLine(current, trimmed);
        } else {
          current = joinLine(current, trimmed);
        }
      } else {
        current = trimmed;
      }
    }
    flush();
    return parts.map((part) => part.trim()).filter(Boolean);
  });
}

/** Celdas de una fila; si el concepto y la primera cifra quedaron pegados, se separan. */
function cellsOf(block) {
  const cells = block.split('\t').map(flat).filter(Boolean);
  const glued = /^(\D{8,}?)\s+((?:₡|CRC|US\$)\s?\d.*)$/.exec(cells[0] ?? '');
  return glued && block.includes('\t') ? [glued[1], glued[2], ...cells.slice(1)] : cells;
}

const NOTES_COLUMN = /condicion|observacion|detalle|descripcion|nota|requisito/;
const NOT_COVERED = /^(no (esta |es )?(cubiert|incluid|amparad)|sin cobertura|excluid)/;

/** Columnas de planes o redes: ninguna cifra puede presentarse como «la» del asegurado. */
const severalValues = (cells, columns) =>
  cells.length > 2 &&
  (columns?.length === cells.length
    ? columns.slice(2).some((column) => !NOTES_COLUMN.test(plain(column)))
    : cells.slice(1).filter((cell) => moneyIn(cell).amount !== null).length > 1);

function titleOf(type, cells, columns) {
  if (cells.length < 2) return cells[0].replace(ITEM, '');
  if (columns?.length === cells.length && cells.length > 2 && (type !== 'coverage' || severalValues(cells, columns)))
    return `${cells[0]}: ${cells
      .slice(1)
      .map((cell, index) => `${columns[index + 1]}: ${cell}`)
      .join('; ')}`;
  return severalValues(cells, columns) ? `${cells[0]}: ${cells.slice(1).join('; ')}` : `${cells[0]}: ${cells[1]}`;
}

/** Nombre de la fila y sus valores; sin encabezado que coincida, las columnas quedan sin rótulo. */
const rowOf = (cells, columns) => ({
  name: cells[0],
  values: cells.slice(1).map((value, index) => ({
    label: columns?.length === cells.length ? columns[index + 1] : null,
    value,
  })),
});

/** rows: añade a cada fila de tabla sus columnas { label, value } (solo para mostrarlas). */
function readClauses(pages, { rows = false } = {}) {
  const clauses = [];
  // Encabezados y pies repetidos en las páginas no son contenido.
  const repeated = new Map();
  const signature = (block) => plain(block).replace(/\d+/g, '#');
  // Solo el primer y el último bloque de cada página pueden ser encabezado o pie.
  const margins = (blocks) => new Set([blocks[0], blocks[1], blocks.at(-1)].filter(Boolean).map(signature));
  for (const page of pages)
    for (const key of margins(blocksOf(page.text))) repeated.set(key, (repeated.get(key) ?? 0) + 1);

  let section = null;
  let heading = null;
  let columns = null;
  // Rótulos para mostrar columnas: solo valen dentro de la misma tabla que su encabezado.
  let rowColumns = null;
  let summary = false;
  let number = null;

  const add = (clauseType, pageNumber, quote, title, amountSource, row) => {
    if (quote.length < MIN_QUOTE || quote.length > 2000 || clauses.length >= MAX_CLAUSES) return;
    const numbers = numbersIn(quote).sort().join('|');
    const duplicate = clauses.some(
      (other) =>
        other.clauseType === clauseType &&
        (plain(other.quote) === plain(quote) ||
          // Un cuadro resumen repite cifras ya leídas en el cuerpo del documento.
          (summary && numbers !== '' && numbersIn(other.quote).sort().join('|') === numbers)),
    );
    if (duplicate) return;
    const money = ['deductible', 'copay', 'limit', 'coverage'].includes(clauseType)
      ? moneyIn(amountSource)
      : { amount: null, currency: null };
    clauses.push({
      clauseType,
      title: (title || quote).slice(0, 200),
      sectionRef: heading?.pageNumber === pageNumber ? heading.text.slice(0, 120) : null,
      pageNumber,
      quote: quote.slice(0, 2000),
      ...money,
      ...(rows && row && { row }),
    });
  };

  for (const { pageNumber, text } of pages) {
    const blocks = blocksOf(text);
    for (const [position, block] of blocks.entries()) {
      const margin = position <= 1 || position === blocks.length - 1;
      if (/pagina \d+ de \d+/.test(plain(block)) || (margin && (repeated.get(signature(block)) ?? 0) >= 3)) continue;
      // 4. El mismo des-guionado que aplica la verificación de citas.
      const quote = flat(dehyphenate(block));
      const lower = plain(block);
      // En definiciones o ejemplos, «Deducible: …» explica el término; no es una condición.
      const labelled = section && section !== 'skip' && LABELS.find(([, pattern]) => pattern.test(lower));
      if (labelled) {
        const label = LABELS.find(([, pattern]) => pattern.test(plain(quote)));
        if (label) add(label[0], pageNumber, quote, quote.slice(quote.indexOf(':') + 1).trim(), quote);
        continue;
      }
      const opened = !block.includes('\n') && headingOf(block, number);
      if (opened) {
        ({ section, number } = opened);
        summary = SUMMARY_SECTION.test(lower);
        heading = { text: quote, pageNumber };
        columns = null;
        rowColumns = null;
        continue;
      }
      if (!section || section === 'skip') continue;
      const cells = cellsOf(block);
      if (block.includes('\t') && TABLE_HEADER.test(plain(cells[0])) && !/\d/.test(block)) {
        columns = cells;
        rowColumns = cells;
        continue;
      }
      // Un párrafo o lo que parece otro encabezado cierran la tabla: ante la duda, sin rótulo.
      const otherHeader = cells.length > 2 && !/\d/.test(block) && cells.every((cell) => cell.length < 30);
      if (!block.includes('\t') || otherHeader) rowColumns = null;
      const isRow = cells.length > 1;
      const isItem = ITEM.test(block);
      if (section === 'economic') {
        // «Consulta general en red ⇥ Copago fijo de ₡5.000»: el concepto está en la segunda celda.
        const concept =
          isRow &&
          (CONCEPTS.find(([, pattern]) => pattern.test(plain(cells[0]))) ??
            (/^copago /.test(plain(cells[1])) ? ['copay'] : null));
        if (concept)
          add(
            concept[0],
            pageNumber,
            quote,
            titleOf(concept[0], cells, columns),
            cells.slice(1).join(' '),
            rowOf(cells, rowColumns),
          );
        continue;
      }
      // La frase introductoria de una lista («lo siguiente:») no es una cláusula.
      if (!isRow && !isItem && quote.endsWith(':') && !/\d/.test(quote)) continue;
      if (section === 'coverage' && !isRow && !isItem) continue;
      // Un renglón que empieza en minúscula continúa el ítem anterior de la lista.
      const previous = clauses.at(-1);
      if (
        !isRow &&
        !isItem &&
        /^\p{Ll}/u.test(quote) &&
        previous?.pageNumber === pageNumber &&
        ITEM.test(previous.quote)
      ) {
        previous.quote = `${previous.quote} ${quote}`.slice(0, 2000);
        previous.title = previous.quote.slice(0, 200);
        continue;
      }
      // La nota sobre cómo se cuentan los plazos no es un período de espera.
      if (section === 'waiting_period' && !isRow && !isItem && !/\d/.test(quote)) continue;
      const several = isRow && severalValues(cells, columns);
      const tabularConcept = isRow && CONCEPTS.find(([, pattern]) => pattern.test(plain(cells[0])));
      const type =
        tabularConcept?.[0] ??
        (section === 'coverage' && isRow && !several && NOT_COVERED.test(plain(cells[1])) ? 'exclusion' : section);
      const amountSource = several ? '' : isRow ? cells[1] : quote;
      add(
        type,
        pageNumber,
        quote,
        titleOf(type, cells, columns),
        amountSource,
        isRow ? rowOf(cells, rowColumns) : null,
      );
    }
  }
  return clauses;
}

const TOPICS = [
  ['covers', ['coverage']],
  ['you_pay', ['deductible', 'copay']],
  ['available', ['limit']],
  ['how_to_use', ['requirement']],
];

// Texto del PDF dirigido al asistente: se conserva como cita, nunca como explicación al asegurado.
const ADDRESSES_ASSISTANT = /ignor[ea]\w* (sus|las|todas)|prompt del sistema|\basistente:/i;

/** Puntos de la explicación para el asegurado sin modelo: los datos leídos, sin reescribirlos. */
function outline(clauses) {
  return TOPICS.flatMap(([topic, types]) =>
    clauses
      .map((clause, index) => ({ clause, index }))
      .filter(({ clause }) => types.includes(clause.clauseType) && !ADDRESSES_ASSISTANT.test(clause.quote))
      .slice(0, 4)
      .map(({ clause, index }) => ({ topic, statement: clause.title.slice(0, 400), clauseIndexes: [index] })),
  );
}

module.exports = { MAX_CLAUSES, VERSION, outline, readClauses };
