// «Mis beneficios»: beneficios, límites y coaseguro leídos del PDF con el lector determinista.
// Lectura local y de solo consulta: no llama a ningún modelo, no guarda nada y no calcula saldos
// oficiales. Cada beneficio conserva su página y su cita literal; lo que el documento no dice
// queda en null (la pantalla lo muestra como «No consta en el documento»).
const { readClauses } = require('./deterministic-reader');
const { policyData } = require('./document-facts');
const { planRows } = require('./plan-rows');
const { quoteMatches, stripAccents } = require('./text-safety');

const plain = (value) => stripAccents(String(value).toLowerCase()).replace(/\s+/g, ' ').trim();
const flat = (value) => String(value).replace(/\s+/g, ' ').trim();

// «20 sesiones por año», «12 consultas por año», «1 por año».
const COUNT =
  /^(?:hasta\s+)?(\d{1,4})\s+(sesion(?:es)?|consultas?|visitas?|chequeos?|usos?|veces)?\s*(?:por|al|cada)\s+(a[ñn]o|vigencia|mes)\b/i;
const MONEY =
  /(?:hasta\s+)?(?:₡|US\$|\$|CRC|USD)\s?\d[\d\u00a0\u202f .,]*\d(?:\s+por\s+(?:año|evento|parto|vigencia|viaje))?/i;
const EXPLICIT_COVERAGE = /(?<!no\s)(?:cobertura|cubre|cubierto)[^.;]{0,60}?\b(\d{1,3})\s*%/i;
const BENEFIT_COINSURANCE = /coaseguro(?:\s+(?:del|de))?\s+(\d{1,3})\s*%/i;
const NO_COINSURANCE = /sin\s+(?:deducible\s+ni\s+)?coaseguro/i;
const NO_COST = /sin\s+costo/i;

const UNITS = {
  sesion: ['sesión', 'sesiones'],
  consulta: ['consulta', 'consultas'],
  visita: ['visita', 'visitas'],
  chequeo: ['chequeo', 'chequeos'],
  uso: ['uso', 'usos'],
  vez: ['vez', 'veces'],
  vec: ['vez', 'veces'],
};
const unitOf = (word, quantity) => {
  const key = word ? plain(word).replace(/es$/, '').replace(/s$/, '') : 'uso';
  return (UNITS[key] ?? UNITS.uso)[quantity === 1 ? 0 : 1];
};

/** Interpreta el límite sin completar nada: solo cantidades de uso o dinero que el texto dice. */
function parseLimit(text) {
  const literal = flat(text ?? '');
  if (!literal) return null;
  const count = COUNT.exec(literal);
  if (count) {
    const quantity = Number(count[1]);
    return { kind: 'count', quantity, unit: unitOf(count[2], quantity), period: plain(count[3]), text: literal };
  }
  const money = MONEY.exec(literal);
  if (money) return { kind: 'money', text: flat(money[0]) };
  return { kind: 'text', text: literal };
}

const capitalize = (value) => value.charAt(0).toUpperCase() + value.slice(1);
const isContinuation = (name) => /^[a-zñáéíóúü(]/.test(name.trim());

/** Filas del PDF → beneficios; las filas partidas por el salto de línea se unen a la anterior. */
function readBenefits(pages) {
  const byPage = new Map(pages.map((page) => [page.pageNumber, page.text]));
  const items = [];
  let previous = null;
  for (const clause of readClauses(pages, { rows: true })) {
    if (clause.clauseType !== 'coverage' && clause.clauseType !== 'limit') continue;
    const { row } = clause;
    if (row) {
      const [first, ...rest] = row.values.map(({ value }) => flat(value));
      if (previous && previous.page === clause.pageNumber && isContinuation(row.name)) {
        // «Hasta ₡ 5 000 000 por» + «evento»; «Hasta ₡ 40 000 000» + «(suma máxima)».
        previous.limitText = flat(`${previous.limitText} ${row.name}`);
        previous.conditions.push(...[first, ...rest].filter(Boolean));
        previous.quotes.push(clause.quote);
        continue;
      }
      if (clause.clauseType !== 'coverage' || isContinuation(row.name)) {
        previous = null;
        continue;
      }
      previous = {
        name: flat(row.name),
        page: clause.pageNumber,
        section: 'table',
        limitText: first ?? '',
        conditions: rest,
        quotes: [clause.quote],
        // «Cobertura | Incluye | Condiciones»: la segunda columna describe, no es un límite.
        describes: /^incluye/.test(plain(row.values[0]?.label ?? '')),
      };
      items.push(previous);
      continue;
    }
    previous = null;
    // Beneficio adicional redactado como frase: «Vacunas del esquema recomendado. Hasta ₡ 150 000…».
    const dot = clause.title.indexOf('. ');
    if (clause.clauseType !== 'coverage' || dot < 3) continue;
    items.push({
      name: flat(clause.title.slice(0, dot)),
      page: clause.pageNumber,
      section: 'additional',
      detail: flat(clause.title.slice(dot + 2)),
      limitText: '',
      conditions: [],
      quotes: [clause.quote],
    });
  }
  return items.map((item) => {
    const pageText = byPage.get(item.page) ?? '';
    const detail = item.detail ?? '';
    // Con varias cifras (prima y tope) se prefiere la que dice «hasta»: es el límite de la cobertura.
    const amounts =
      item.section === 'additional' ? [...detail.matchAll(new RegExp(MONEY.source, 'gi'))].map(([m]) => m) : [];
    const money = amounts.find((amount) => /^hasta/i.test(amount)) ?? (amounts.length === 1 ? amounts[0] : null);
    const limitText = item.section === 'additional' ? (money ? capitalize(flat(money)) : detail) : item.limitText;
    return {
      ...item,
      limitText,
      conditions: detail ? [detail] : item.conditions,
      quoteVerified: item.quotes.every((quote) => quoteMatches(pageText, quote)),
    };
  });
}

/** Coaseguro general de la póliza, solo si el documento rotula red y fuera de la red. */
function readPolicyCoinsurance(pages) {
  for (const { pageNumber, text } of pages) {
    const compact = flat(text);
    const summary =
      /coaseguro[^%]{0,80}?red preferente\s*\/\s*fuera de la red\)?\s*(\d{1,3})\s*%\s*\/\s*(\d{1,3})\s*%/i.exec(
        compact,
      );
    if (summary)
      return {
        page: pageNumber,
        quote: flat(summary[0]),
        inNetwork: Number(summary[1]),
        outOfNetwork: Number(summary[2]),
      };
  }
  for (const clause of readClauses(pages, { rows: true })) {
    const percents = clause.row?.values.map(({ value }) => /^(\d{1,3})\s*%$/.exec(flat(value))?.[1]);
    if (
      !clause.row ||
      !/^coaseguro/.test(plain(clause.row.name)) ||
      percents.length !== 2 ||
      percents.includes(undefined)
    )
      continue;
    const text = flat(pages.find((page) => page.pageNumber === clause.pageNumber)?.text ?? '');
    const network = plain(text).indexOf('red preferente');
    const outside = plain(text).indexOf('fuera de la red');
    if (network >= 0 && outside > network)
      return {
        page: clause.pageNumber,
        quote: clause.quote,
        inNetwork: Number(percents[0]),
        outOfNetwork: Number(percents[1]),
      };
  }
  return null;
}

const rootsOf = (value) =>
  plain(value)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2)
    .map((word) => word.slice(0, 6));

// Palabras de encabezado de una fila de sumas: «Máximo por hospitalización» nombra a Hospitalización.
const LIMIT_WORDS = new Set(['maximo', 'limite', 'suma', 'sublim', 'tope', 'por']);

/** Fila «Beneficio ⇥ ₡ …» de la tabla de sumas: empieza como el beneficio y nombra lo mismo. */
function limitRow(rows, name) {
  const wanted = rootsOf(name);
  return rows.find((row) => {
    const own = rootsOf(row.label).filter((root) => !LIMIT_WORDS.has(root));
    // Un límite para el extranjero no es el límite local del beneficio.
    const abroad = /extranjero|internacional/.test(row.label) && !/extranjero|internacional/.test(plain(name));
    return !abroad && own[0] === wanted[0] && wanted.every((root) => own.includes(root)) && /₡\s?\d/.test(row.value);
  });
}

/** Beneficios cuya tabla solo describe: el límite sale de la tabla de sumas, o no consta. */
function withPlanLimit(item, rows) {
  const row = limitRow(rows, item.name);
  const abroad = /^urgencias$/.test(plain(item.name))
    ? rows.find((other) => /^urgencia en el extranjero$/.test(other.label))
    : null;
  return {
    ...item,
    limit: row ? { kind: 'money', text: row.value } : null,
    conditions: [
      `Incluye: ${item.limitText}`,
      ...item.conditions,
      ...(abroad ? [`En el extranjero: ${abroad.value}`] : []),
    ],
    extra: [row, abroad].filter(Boolean).map(({ page, quote }) => ({ page, quote })),
  };
}

const complement = (percent) => (percent >= 0 && percent <= 100 ? 100 - percent : null);

const PERCENT = /(\d{1,3})\s*%/;
const ABROAD = /extranjero|internacional/;
const OUT_OF_NETWORK = /fuera de (?:la )?red/;
// Palabras de la fila que no nombran al beneficio: «Coaseguro hospitalario en red» nombra a Hospitalización.
const COST_WORDS = new Set(['coaseg', 'copago', 'deduci']);

/**
 * Cobertura derivada de las filas «Concepto ⇥ N % de coaseguro» de la tabla de participación que nombran al
 * beneficio. Solo con un coaseguro en la red (o general): una fila «fuera de red» sola, o de otro ámbito
 * (internacional), no es la cobertura del beneficio. Siempre rotulada como derivada, con las filas que cita.
 */
function costSharing(item, rows) {
  const [head] = rootsOf(item.name);
  if (!head) return null;
  const abroadName = ABROAD.test(plain(item.name));
  const matches = rows.filter((row) => {
    const percent = PERCENT.exec(row.value)?.[1];
    return (
      percent !== undefined &&
      // La fila debe EMPEZAR nombrando al beneficio: «Medicamentos ambulatorios» no es «Ambulancia terrestre».
      rootsOf(row.label).filter((root) => !COST_WORDS.has(root))[0] === head &&
      (abroadName || !ABROAD.test(row.label)) &&
      /coaseguro|a cargo del asegurado/.test(plain(`${row.label} ${row.value}`))
    );
  });
  const inside = matches.find((row) => !OUT_OF_NETWORK.test(row.label));
  if (!inside) return null;
  const outside = matches.find((row) => OUT_OF_NETWORK.test(row.label));
  const percent = complement(Number(PERCENT.exec(inside.value)[1]));
  if (percent === null) return null;
  const outPercent = outside ? complement(Number(PERCENT.exec(outside.value)[1])) : null;
  const sources = [inside, outside].filter(Boolean).map(({ page, quote }) => ({ page, quote }));
  if (outPercent !== null)
    return {
      coverage: {
        kind: 'policy_coinsurance',
        percent,
        outOfNetworkPercent: outPercent,
        page: inside.page,
        label: 'según el coaseguro de su póliza',
      },
      sources,
    };
  const inNetwork = /\ben red\b/.test(inside.label) ? ' en la red' : '';
  const afterDeductible = /despues del deducible/.test(plain(inside.value)) ? ', después del deducible' : '';
  return {
    coverage: {
      kind: 'benefit_coinsurance',
      percent,
      label: `según el coaseguro indicado para este beneficio${inNetwork}${afterDeductible}`,
    },
    sources,
  };
}

/** Porcentaje de cobertura: el propio del beneficio o, rotulado como tal, el derivado del coaseguro. */
function coverageOf(item, policy) {
  const text = flat([item.limitText, ...item.conditions].join(' '));
  const explicit = EXPLICIT_COVERAGE.exec(text);
  if (explicit && Number(explicit[1]) <= 100 && !/coaseguro|copago|deducible/i.test(explicit[0]))
    return { kind: 'explicit', percent: Number(explicit[1]), label: null };
  const own = BENEFIT_COINSURANCE.exec(text);
  if (own && complement(Number(own[1])) !== null)
    return {
      kind: 'benefit_coinsurance',
      percent: complement(Number(own[1])),
      label: 'según el coaseguro indicado para este beneficio',
    };
  if (NO_COINSURANCE.test(text))
    return { kind: 'no_coinsurance', percent: null, label: 'sin coaseguro según el documento' };
  if (NO_COST.test(text))
    return { kind: 'no_cost', percent: null, label: 'sin costo para el asegurado según el documento' };
  if (policy && complement(policy.inNetwork) !== null)
    return {
      kind: 'policy_coinsurance',
      percent: complement(policy.inNetwork),
      outOfNetworkPercent: complement(policy.outOfNetwork),
      page: policy.page,
      label: 'según el coaseguro de su póliza',
    };
  return null;
}

const slug = (value) =>
  plain(value)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

function buildBenefitOverview(pages, version = {}) {
  const policy = readPolicyCoinsurance(pages);
  const rows = planRows(pages);
  const benefits = readBenefits(pages)
    .filter((item) => item.quoteVerified)
    .map((item) => ({ item, plan: item.describes ? withPlanLimit(item, rows) : null }))
    // Las tablas «Incluye» no traen cobertura propia: sale del coaseguro de la tabla de participación.
    .map(({ item, plan }) => ({ item, plan, sharing: plan ? costSharing(item, rows) : null }))
    .map(({ item, plan, sharing }) => ({
      key: `${slug(item.name)}-p${item.page}`,
      name: item.name,
      page: item.page,
      section: item.section,
      optional: /\bopcional\b/i.test(item.name) || /prima adicional/i.test(item.limitText),
      limit: plan ? plan.limit : parseLimit(item.limitText),
      conditions: plan ? plan.conditions : item.conditions,
      // Citas adicionales del límite cuando viene de otra tabla.
      ...(plan && { extraSources: [...plan.extra, ...(sharing?.sources ?? [])] }),
      coverage: plan ? (sharing?.coverage ?? null) : coverageOf(item, policy),
      quote: flat(item.quotes.join(' ')),
      quoteVerified: true,
    }))
    // Una misma fila no se muestra dos veces.
    .filter((item, index, all) => all.findIndex((other) => other.key === item.key) === index);
  return { documentData: pages.length ? policyData(pages, version) : null, policyCoinsurance: policy, benefits };
}

/** «Mi consumo»: lo registrado por la persona; nunca un saldo oficial de la aseguradora. */
function withUsage(overview, records) {
  const registered = records.map((record) => ({ ...record, plain: plain(record.name) }));
  const taken = new Set();
  // Igualdad exacta primero; la inclusión solo vale si es inequívoca (un único candidato libre).
  const matchFor = (name) => {
    const exact = registered.find((record) => record.plain === name && !taken.has(record.id));
    if (exact) return exact;
    const close = (record, other) =>
      Math.min(record.plain.length, other.length) >= 6 &&
      (record.plain.includes(other) || other.includes(record.plain));
    // Un registro que se parece a varios beneficios es ambiguo: no se asigna a ninguno.
    const near = registered.filter(
      (record) =>
        !taken.has(record.id) &&
        close(record, name) &&
        overview.benefits.filter((item) => close(record, plain(item.name))).length === 1,
    );
    return near.length === 1 ? near[0] : null;
  };
  return {
    ...overview,
    benefits: overview.benefits.map((item) => {
      const match = matchFor(plain(item.name));
      if (match) taken.add(match.id);
      const used = match ? Number(match.quantityUsed ?? 0) : 0;
      const contracted = item.limit?.kind === 'count' ? item.limit.quantity : null;
      return {
        ...item,
        usage: {
          benefitId: match?.id ?? null,
          registeredCount: match ? Number(match.registeredCount ?? 0) : 0,
          used: contracted === null ? null : used,
          available: contracted === null ? null : Math.max(0, contracted - used),
        },
      };
    }),
  };
}

module.exports = { buildBenefitOverview, parseLimit, withUsage };
