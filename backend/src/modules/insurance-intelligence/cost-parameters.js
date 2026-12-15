// Parámetros de costo de una póliza leídos del PDF vigente, de solo lectura y con su página.
// Cada dato es un «hecho» con estado: identified | zero_explicit | not_applicable | not_found.
// Nada se infiere: lo que el documento no dice queda en not_found y nunca se trata como cero.
const { buildBenefitOverview } = require('./benefit-overview');
const { planRows } = require('./plan-rows');
const { quoteMatches, stripAccents } = require('./text-safety');

const plain = (value) => stripAccents(String(value).toLowerCase()).replace(/\s+/g, ' ').trim();
const flat = (value) => String(value).replace(/\s+/g, ' ').trim();

const NOT_FOUND = Object.freeze({ status: 'not_found', value: null, text: null, page: null, quote: null });
const fact = (status, value, extra = {}) => ({ status, value, text: null, page: null, quote: null, ...extra });

const MONEY = /(₡|US\$|\$|CRC|USD)\s?(\d[\d\u00a0\u202f .,]*)/;
const PERCENT = /(\d{1,3}(?:[.,]\d+)?)\s*%/;

/** «₡ 1 500 000» → { currency, cents }. Los separadores de miles se descartan; no se redondea. */
function parseMoney(text) {
  const match = MONEY.exec(String(text));
  if (!match) return null;
  let digits = match[2].replace(/[\u00a0\u202f\s]/g, '').replace(/[.,]+$/, '');
  if (/^\d{1,3}([.,]\d{3})+$/.test(digits)) digits = digits.replace(/[.,]/g, '');
  else digits = digits.replace(',', '.');
  const value = Number(digits);
  if (!Number.isFinite(value)) return null;
  return { currency: match[1] === '₡' || match[1] === 'CRC' ? 'CRC' : 'USD', cents: Math.round(value * 100) };
}

/** Celda de tabla → hecho de dinero o de porcentaje. */
function cellFact(cell, kind, source) {
  const text = flat(cell ?? '');
  if (!text) return { ...NOT_FOUND };
  const base = { text, ...source };
  if (/^no aplica/.test(plain(text))) return fact('not_applicable', null, base);
  if (kind === 'percent') {
    const found = PERCENT.exec(text);
    if (!found) return { ...NOT_FOUND };
    const value = Number(found[1].replace(',', '.'));
    return fact(value === 0 ? 'zero_explicit' : 'identified', value, base);
  }
  const money = parseMoney(text);
  if (!money) return /^(ninguno|sin )/.test(plain(text)) ? fact('zero_explicit', 0, base) : { ...NOT_FOUND };
  return fact(money.cents === 0 ? 'zero_explicit' : 'identified', money.cents, { ...base, currency: money.currency });
}

const MONTHS = {
  enero: 1,
  febrero: 2,
  marzo: 3,
  abril: 4,
  mayo: 5,
  junio: 6,
  julio: 7,
  agosto: 8,
  septiembre: 9,
  setiembre: 9,
  octubre: 10,
  noviembre: 11,
  diciembre: 12,
};
const iso = (d, m, y) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** «Desde el 1 de enero de 2026 hasta el 31 de diciembre de 2026» → { from, to } (ISO). */
function parseValidity(text) {
  const dates = [...plain(text ?? '').matchAll(/(\d{1,2}) de ([a-z]+) de (\d{4})/g)]
    .map(([, d, month, y]) => (MONTHS[month] ? iso(d, MONTHS[month], y) : null))
    .filter(Boolean);
  return dates.length ? { from: dates[0], to: dates[1] ?? null } : null;
}

const paragraphs = (text) =>
  String(text)
    .split(/\n[ \t]*\n/)
    .filter((block) => block.trim());
const verified = (pageText, quote) => quoteMatches(pageText, quote);

/** Separa del rótulo un valor pegado al final: «Copago por consulta ₡ 8 000». */
function peelValue(label) {
  const match = /^(.*?[^\d₡$])\s+((?:₡|US\$|\$|CRC|USD)\s?\d[\d\u00a0\u202f .,]*|\d{1,3}\s?%)$/.exec(label);
  return match ? { label: match[1], value: match[2] } : { label, value: null };
}

/** Tabla con columnas «Red Preferente | Fuera de la red»: filas de condiciones económicas. */
function readColumnRows(pages) {
  const rows = [];
  for (const { pageNumber, text } of pages) {
    const blocks = paragraphs(text);
    const header = blocks.findIndex((block) => {
      const lowered = plain(block);
      return (
        (block.match(/\t/g) ?? []).length >= 2 &&
        lowered.includes('red preferente') &&
        lowered.includes('fuera de la red')
      );
    });
    if (header < 0) continue;
    for (const block of blocks.slice(header + 1)) {
      if (!block.includes('\t') || /^\d+\.\s/.test(block.trim())) break;
      const cells = block.replace(/\n/g, ' ').split('\t').map(flat).filter(Boolean);
      let [label, inside, outside] = cells;
      if (cells.length === 2) {
        const peeled = peelValue(cells[0]);
        if (peeled.value) [label, inside, outside] = [peeled.label, peeled.value, cells[1]];
      }
      if (label && inside && outside)
        rows.push({ label, inside, outside, page: pageNumber, quote: flat(block), pageText: text });
    }
  }
  return rows;
}

/** Resumen «Dato (Red Preferente / fuera de la red) A / B»: respaldo cuando no hay tabla de columnas. */
function readSummaryRows(pages) {
  const rows = [];
  for (const { pageNumber, text } of pages)
    for (const block of paragraphs(text)) {
      const flatBlock = block.replace(/\n/g, ' ');
      const cells = flatBlock.split('\t').map(flat);
      const labelled = /\(red preferente\s*\/\s*fuera de la red\)/i.test(cells[0] ?? '');
      const pair = (cells[1] ?? '').split('/').map(flat);
      if (cells.length === 2 && labelled && pair.length === 2)
        rows.push({
          label: cells[0],
          inside: pair[0],
          outside: pair[1],
          page: pageNumber,
          quote: flat(flatBlock),
          pageText: text,
        });
    }
  return rows;
}

/** «Consulta general en red ⇥ Copago fijo de ₡5.000»: copagos de una tabla de participación. */
function readConsultRows(pages) {
  const rows = planRows(pages);
  const outside = rows.find((row) => /^consulta fuera de (la )?red$/.test(row.label));
  return rows.flatMap((row) => {
    const kind = /^consulta (general|especialista|de especialista) en (la )?red$/.exec(row.label)?.[1];
    const copay = kind && /copago[^₡]*(₡\s?\d[\d .]*\d)/i.exec(row.value)?.[1];
    return copay
      ? [
          {
            label: `Copago por consulta ${kind.replace('de ', '')}`,
            inside: flat(copay),
            outside: outside?.value ?? 'No consta',
            page: row.page,
            quote: row.quote,
          },
        ]
      : [];
  });
}

/** Coaseguro por modalidad declarado en filas «… en red» y «… fuera de red». */
function readCoinsuranceRows(rows) {
  const inside = rows.find((row) => /^coaseguro[a-z ]* en (la )?red$/.test(row.label));
  const outside = rows.find((row) => /^coaseguro[a-z ]* fuera de (la )?red$/.test(row.label));
  if (!inside || !outside) return null;
  const side = (row, key) =>
    cellFact(row.value, 'percent', { page: row.page, quote: row.quote, label: row.name, side: key });
  return { in: side(inside, 'in'), out: side(outside, 'out'), hospitalOnly: /hospitalari/.test(inside.label) };
}

/**
 * Participación propia de cada servicio cuando el coaseguro general es solo hospitalario: nada se
 * hereda, y las consultas, medicamentos, diagnóstico y urgencia internacional llevan la suya.
 */
function participationByService(rows, services, consults) {
  const none = () => ({ ...NOT_FOUND });
  const percent = (row) => cellFact(row.value, 'percent', { page: row.page, quote: row.quote, label: row.name });
  const find = (pattern) => rows.find((row) => pattern.test(row.label) && /%|₡/.test(row.value));
  const drugs = find(/^medicamentos/);
  const drugRow = rows.find((row) => /^medicamentos/.test(row.label) && /%/.test(row.value));
  const diagnosis = find(/^diagnostico[a-z ]* en (la )?red$/);
  const abroad = rows.find((row) => /^urgencia internacional$/.test(row.label));
  const own = services.map((service) => {
    const name = plain(service.name);
    if (/^(hospitalizacion|cirugia)/.test(name)) return service;
    if (/^medicamentos/.test(name) && drugs && drugRow)
      return { ...service, coinsurance: { in: percent(drugRow), out: percent(drugRow) } };
    if (/^diagnostico/.test(name) && diagnosis)
      return { ...service, coinsurance: { in: percent(diagnosis), out: none() } };
    return { ...service, coinsurance: { in: none(), out: none() } };
  });
  const extra = (row, key, name, copay, coinsurance, deductible) => ({
    key: `${key}-p${row.page}`,
    name,
    page: row.page,
    quote: row.quote,
    optional: false,
    limit: null,
    copay,
    coinsurance,
    ...(deductible && { deductible }),
    coverage: null,
    scope: ['in', 'out'],
    deductibleWaived: false,
  });
  const outside = rows.find((row) => /^consulta fuera de (la )?red$/.test(row.label));
  for (const row of consults) {
    const source = { page: row.page, quote: row.quote, label: row.label };
    const money = parseMoney(row.inside);
    const copayFact = fact('identified', money.cents, { ...source, currency: money.currency, text: row.inside });
    const zero = fact('zero_explicit', 0, { ...source, text: 'El copago en red sustituye al coaseguro' });
    const item = extra(
      row,
      row.label.toLowerCase().replace('copago por ', '').replace(/ /g, '-'),
      row.label.replace('Copago por consulta', 'Consulta'),
      { in: copayFact, out: none() },
      { in: zero, out: outside ? percent(outside) : none() },
    );
    // Consultas en red: solo el copago, sin deducible (lo sustituye el copago fijo).
    item.scope = ['in'];
    item.deductibleWaived = true;
    own.push(item);
  }
  if (abroad) {
    const source = { page: abroad.page, quote: abroad.quote, label: abroad.name };
    const money = parseMoney(abroad.value);
    const both = { in: percent(abroad), out: percent(abroad) };
    const perEvent =
      money && fact('identified', money.cents, { ...source, currency: money.currency, text: abroad.value });
    own.push(
      extra(
        abroad,
        'urgencia-internacional',
        'Urgencia internacional',
        { in: none(), out: none() },
        both,
        perEvent && { in: perEvent, out: perEvent },
      ),
    );
  }
  return own;
}

const dmy = (value) => {
  const found = /(\d{2})\/(\d{2})\/(\d{4})/.exec(value ?? '');
  return found ? `${found[3]}-${found[2]}-${found[1]}` : null;
};

const stems = (value) =>
  plain(value)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2 && !['por', 'con', 'del', 'las', 'los', 'para'].includes(word))
    .map((word) => word.slice(0, 6));

/** El rótulo del copago («consulta de medicina general») pertenece al servicio si sus raíces coinciden. */
const sameService = (phrase, name) => {
  const wanted = stems(phrase);
  const available = new Set(stems(name));
  return wanted.length > 0 && wanted.every((stem) => available.has(stem));
};

function networkFacts(rows) {
  const make = (pattern, kind, exclude) => {
    const row = rows.find((item) => pattern.test(plain(item.label)) && !(exclude && exclude.test(plain(item.label))));
    if (!row) return { in: { ...NOT_FOUND }, out: { ...NOT_FOUND } };
    const source = (side) => ({ page: row.page, quote: row.quote, label: flat(row.label), side });
    const found = (cell, side) => {
      const result = cellFact(cell, kind, source(side));
      return verified(row.pageText, row.quote) ? result : { ...NOT_FOUND };
    };
    return { in: found(row.inside, 'in'), out: found(row.outside, 'out') };
  };
  return {
    deductible: make(/deducible/),
    coinsurance: make(/coaseguro/, 'percent', /tope/),
    coinsuranceCap: make(/tope de coaseguro/),
  };
}

function singleFact(pages, pattern, kind) {
  for (const { pageNumber, text } of pages)
    for (const block of paragraphs(text)) {
      const cells = block.replace(/\n/g, ' ').split('\t').map(flat);
      if (cells.length === 2 && pattern.test(plain(cells[0]))) {
        const quote = flat(block);
        if (!verified(text, quote)) continue;
        return cellFact(cells[1], kind, { page: pageNumber, quote, label: cells[0] });
      }
    }
  return { ...NOT_FOUND };
}

/** Parámetros de costo de la póliza a partir de las páginas (ya minimizadas) de su PDF. */
function readCostParameters(pages, version = {}) {
  const overview = buildBenefitOverview(pages, version);
  const columnRows = readColumnRows(pages);
  const rows = columnRows.length ? columnRows : readSummaryRows(pages);
  const listed = planRows(pages);
  const byRows = rows.length ? null : readCoinsuranceRows(listed);
  const network = networkFacts(rows);
  if (byRows) network.coinsurance = { in: byRows.in, out: byRows.out };
  const hasNetworks = rows.length > 0 || Boolean(byRows);
  // Sin distinción de red, un dato único aplica a ambas modalidades (marcado como tal).
  const generic = (pattern, kind) => {
    const found = singleFact(pages, pattern, kind);
    return { in: found, out: found };
  };
  const deductible =
    hasNetworks && network.deductible.in.status !== 'not_found' ? network.deductible : generic(/^deducible/, 'money');
  const coinsurance =
    hasNetworks && network.coinsurance.in.status !== 'not_found'
      ? network.coinsurance
      : generic(/^coaseguro/, 'percent');
  const sumInsured = singleFact(pages, /suma maxima asegurada|maximo anual por asegurado/, 'money');

  const consults = rows.length ? [] : readConsultRows(pages);
  const copayRows = [...rows, ...consults].filter((row) => /^copago por /.test(plain(row.label)));
  const listedServices = overview.benefits.map((benefit) => {
    const own = copayRows.find((row) => sameService(row.label.replace(/^copago por /i, ''), benefit.name));
    const text = flat(benefit.conditions.join(' '));
    const stated = /copago de\s+((?:₡|US\$|\$|CRC|USD)\s?\d[\d\u00a0\u202f .,]*)/i.exec(text);
    const copay = { in: { ...NOT_FOUND }, out: { ...NOT_FOUND } };
    if (own) {
      const source = (side) => ({ page: own.page, quote: own.quote, label: flat(own.label), side });
      copay.in = cellFact(own.inside, 'money', source('in'));
      copay.out = cellFact(own.outside, 'money', source('out'));
      // «Coaseguro del 30 %» en lugar de copago: el copago no aplica fuera de la red.
      if (copay.out.status === 'not_found' && /coaseguro/.test(plain(own.outside)))
        copay.out = fact('not_applicable', null, { text: flat(own.outside), ...source('out') });
    } else if (stated) {
      const money = parseMoney(stated[1]);
      copay.in = fact('identified', money.cents, {
        currency: money.currency,
        text: flat(stated[0]),
        page: benefit.page,
        quote: benefit.quote,
      });
    }
    const limit = benefit.limit;
    const limitMoney = limit?.kind === 'money' ? parseMoney(limit.text) : null;
    const waivedText = /sin deducible|no aplica deducible/.test(plain(text + ' ' + benefit.quote));
    const redOnly = /red preferente/.test(plain(text + ' ' + benefit.quote));
    return {
      key: benefit.key,
      name: benefit.name,
      page: benefit.page,
      quote: benefit.quote,
      optional: benefit.optional,
      limit: limit && {
        kind: limit.kind,
        text: limit.text,
        quantity: limit.quantity ?? null,
        unit: limit.unit ?? null,
        cents: limitMoney?.cents ?? null,
        currency: limitMoney?.currency ?? null,
      },
      copay,
      coverage: benefit.coverage,
      // Dónde rige lo que el texto del beneficio dice de deducible y coaseguro: «en la Red Preferente» limita a la red.
      scope: redOnly ? ['in'] : ['in', 'out'],
      deductibleWaived: waivedText,
    };
  });

  const services = byRows?.hospitalOnly ? participationByService(listed, listedServices, consults) : listedServices;

  const documentText = pages.map((page) => page.text).join('\n');
  const afterDeductible = pages
    .map((page) => ({ page: page.pageNumber, text: flat(page.text) }))
    .map(({ page, text }) => ({
      page,
      match:
        /(coaseguro[^.]{0,120}despu[eé]s de aplicar el deducible|primero se resta el saldo de deducible[^.]{0,120})/i.exec(
          text,
        ),
    }))
    .find((item) => item.match);
  const example = pages
    .map((page) => ({
      page: page.pageNumber,
      match:
        /factura de (?:₡|US\$|\$|CRC|USD)\s?[\d\u00a0\u202f .,]+[^.]{0,200}?(?:paga primero el deducible|deducible)/i.exec(
          flat(page.text),
        ),
    }))
    .find((item) => item.match);
  const validity = overview.documentData?.validity?.value ?? null;
  const currencies = new Set([
    ...(deductible.in.currency ? [deductible.in.currency] : []),
    ...services.map((s) => s.limit?.currency).filter(Boolean),
  ]);

  return {
    demo: /documento ficticio de demostraci[oó]n/i.test(flat(documentText)),
    documentData: overview.documentData,
    validity:
      parseValidity(validity) ??
      (dmy(listed.find((row) => row.label === 'inicio')?.value) && {
        from: dmy(listed.find((row) => row.label === 'inicio').value),
        to: dmy(listed.find((row) => row.label === 'finalizacion')?.value),
      }),
    currency: currencies.size === 1 ? [...currencies][0] : currencies.has('CRC') ? 'CRC' : null,
    hasNetworks,
    deductible,
    coinsurance,
    coinsuranceCap: network.coinsuranceCap,
    sumInsured,
    // La póliza no fija una tarifa reconocida salvo que lo diga: no se supone igual a la factura.
    recognizedTariff: { ...NOT_FOUND },
    order: afterDeductible
      ? fact('identified', 'deductible_first', { page: afterDeductible.page, quote: flat(afterDeductible.match[1]) })
      : { ...NOT_FOUND },
    invoiceBasis: example
      ? fact('identified', 'invoice', { page: example.page, quote: flat(example.match[0]) })
      : { ...NOT_FOUND },
    copayListed: copayRows.length > 0,
    services,
    // Si el coaseguro general es solo hospitalario no se aplica a otros servicios.
    hospitalCoinsurance: Boolean(byRows?.hospitalOnly),
  };
}

/** Filas con valores por red; sin tabla de columnas, los copagos de consulta de la participación. */
function readNetworkRows(pages) {
  const rows = readColumnRows(pages);
  return rows.length ? rows : readConsultRows(pages).map((row) => ({ ...row }));
}

module.exports = { parseMoney, parseValidity, readCostParameters, readNetworkRows };
