// SeguroChat conversacional: explica conceptos y entrega datos exactos YA GUARDADOS (datos de la
// póliza y montos registrados), sin modelo, sin cuota y sin consentimiento de IA porque nada sale.
// No calcula costos, no revisa expedientes, no analiza finanzas ni lista proveedores: para eso dirige
// al módulo correspondiente. Cada dato del contrato lleva su cita y si ya fue confirmado.
const claims = require('../claims-tracking/claims.service');
const finance = require('../insurance-finance/finance.service');
const benefitUsage = require('../insurance-policies/benefit.service');
const reader = require('./policy-reader.service');
const { withUsage } = require('./benefit-overview');
const { DISCLAIMER } = require('./answer.service');
const { NO_GUARANTEE_NOTICE, requestsGuaranteedPayout, requestsPrivateDisclosure } = require('./safety-intents');
const { SERVICES, detectIntent } = require('./chat-intents');
const { matchExclusions } = require('./exclusion-match');
const { answerScenario } = require('./scenario-answers');
const { keywords, stripAccents } = require('./text-safety');

const plain = (value) => stripAccents(String(value).toLowerCase()).replace(/\s+/g, ' ').trim();
const flat = (value) => String(value).replace(/\s+/g, ' ').trim();
const sentence = (value) => {
  const text = flat(value).replace(/[.;:]+$/, '');
  return text ? `${text}.` : '';
};
const lower = (value) => value.charAt(0).toLowerCase() + value.slice(1);
const joined = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} y ${items.at(-1)}`);
const numbered = (items) => items.map((item, index) => `(${index + 1}) ${lower(item)}`).join('; ');
/** Monto exacto: sin decimales solo cuando no los tiene. */
const amount = (value, currency) =>
  new Intl.NumberFormat('es-CR', {
    style: 'currency',
    currency,
    minimumFractionDigits: Number.isInteger(Number(value)) ? 0 : 2,
    maximumFractionDigits: 2,
  })
    .format(Number(value))
    .replace(/\s/g, ' ')
    .replace(/₡(?=\d)/, '₡ ');
const factText = (item) =>
  ['identified', 'zero_explicit', 'not_applicable'].includes(item?.status) ? item.text : null;

/** Módulos del menú del asegurado (frontend/src/components/private/navigation.ts). */
const MODULES = {
  costs: { label: 'Estimar costos', path: '/asegurado/estimar-costos' },
  claims: { label: 'Mis reembolsos', path: '/asegurado/reembolsos' },
  documents: { label: 'Mis documentos', path: '/asegurado/documentos' },
  finance: { label: 'Mis finanzas', path: '/asegurado/finanzas' },
  network: { label: 'Red de atención', path: '/asegurado/red-atencion' },
  benefits: { label: 'Mis beneficios', path: '/asegurado/beneficios' },
  preanalysis: { label: 'Preanálisis de cobertura', path: '/asegurado/preanalisis' },
};

const PENDING_LABEL = 'identificado en su PDF, pendiente de confirmar';

/** Datos guardados de la póliza y constructores de puntos citados. */
async function loadContext(ctx, version) {
  const stored = await reader.loadPolicyFacts(ctx, version.policyId, version.versionId).catch(() => null);
  const facts = stored?.facts ?? null;
  let sequence = 0;
  const cite = (page, quote, title, sectionRef = null) => {
    if (!page || !quote) return null;
    sequence += 1;
    return {
      ref: `P${sequence}`,
      type: 'clause',
      id: `pdf:p${page}:${sequence}`,
      quote: flat(quote),
      title: flat(title ?? quote).slice(0, 200),
      pageNumber: page,
      sectionRef,
      sourceUrl: null,
      verifiedAt: null,
    };
  };
  /** Punto respaldado por el contrato; sin cita no se afirma. */
  const fromPdf = (statement, sources) => {
    const citations = sources.filter(Boolean);
    if (!citations.length) return null;
    const confirmed = citations.every((c) => stored.isConfirmed(c.pageNumber, c.quote));
    return { statement, basis: confirmed ? 'contract_confirmed' : 'contract_pending', citations };
  };
  const fromClause = (clause, statement) =>
    fromPdf(statement ?? flat(clause.quote), [cite(clause.pageNumber, clause.quote, clause.title, clause.sectionRef)]);
  const fromNote = (row, statement) => row && fromPdf(statement, [cite(row.pageNumber, row.quote)]);
  return { ctx, version, stored, facts, cite, fromPdf, fromClause, fromNote };
}

const ofType = (data, type) => (data.facts?.clauses ?? []).filter((clause) => clause.clauseType === type);
const requirement = (data, pattern) => ofType(data, 'requirement').find((c) => pattern.test(plain(c.quote)));
const reimbursementDocuments = (data) =>
  ofType(data, 'requirement')
    .filter((c) => /reclamo|reembolso/i.test(c.sectionRef ?? '') && /^\d+\.\d+\s/.test(c.quote))
    .map((clause) => ({ clause, title: flat(clause.quote.replace(/^\d+\.\d+\s+/, '')).replace(/\.$/, '') }));

async function benefitsOf(data) {
  if (!data.benefits) {
    const overview = data.facts?.overview;
    const usage = overview ? await benefitUsage.usageSummary(data.ctx, data.version.policyId).catch(() => []) : [];
    data.benefits = overview ? withUsage(overview, usage).benefits : [];
  }
  return data.benefits;
}

const usageText = (item) =>
  item.usage?.used
    ? ` Según lo que usted registró en SegurIA, lleva ${item.usage.used} y quedarían ${item.usage.available}; no es un saldo oficial.`
    : '';

function benefitStatement(item) {
  const limit = item.limit ? `: ${item.limit.text}` : '';
  // En los beneficios redactados como frase el límite ya es la frase completa: no se repite.
  const detail = item.conditions.join(' ');
  const conditions = detail && flat(detail) !== flat(item.limit?.text ?? '') ? ` ${sentence(detail)}` : '';
  const optional = item.optional ? ' Es opcional: requiere prima adicional y solo aplica si la contrató.' : '';
  return `${sentence(`${item.name}${limit}`)}${conditions}${optional}${usageText(item)}`;
}
const benefitPoint = (data, item) =>
  data.fromPdf(benefitStatement(item), [data.cite(item.page, item.quote, item.name, 'Beneficios')]);

// ---------------------------------------------------------------------------------- Coberturas

const GENERIC_STEMS = keywords(
  'consulta sesion atencion medico medica terapia servicio servicios tratamiento enfermedad enfermedades gastos cuanto cuantas podria usar tiene incluye beneficio beneficios salud seguro poliza cubre cubierto cubierta mental fisica cirugia hospitalizacion emergencia dental autorizacion previa exclusiones excluye excluido restricciones restriccion cuales condiciones aprovechar aprovecho decime digame favor quiero saber anual limite periodo periodos espera plazo carencia aplica aplican general completo tengo puedo ademas tambien necesito derecho maximo familia asegurado medicos',
);
const subjects = (message) => [...keywords(message)].filter((stem) => !GENERIC_STEMS.has(stem));
const mentions = (text, stems) => {
  const own = keywords(text);
  return stems.some((stem) => own.has(stem));
};

async function coverageAll(data) {
  const benefits = await benefitsOf(data);
  if (!benefits.length) return null;
  const sum = data.facts.costs.sumInsured;
  const names = benefits.filter((item) => !item.optional).slice(0, 6);
  return {
    route: 'coverage_ai',
    text: `Su póliza cubre, entre otros: ${joined(names.map((item) => lower(item.name)))}. Abajo están los ${benefits.length} beneficios con su límite.`,
    points: [
      sum.status === 'identified' &&
        data.fromPdf(`Suma máxima asegurada anual por persona: ${sum.text}.`, [data.cite(sum.page, sum.quote)]),
      ...benefits.map((item) => benefitPoint(data, item)),
    ],
    needsConfirmation: [
      'Los límites no son saldos disponibles: la aseguradora confirma lo ya utilizado y si un caso está cubierto.',
    ],
    module: MODULES.benefits,
    private: benefits.some((item) => item.usage?.used),
  };
}

const COPAY_ROWS = { specialist: /especialista/, consult: /consulta/, emergency: /emergencia/ };
const copayRows = (data) => (data.facts?.networkRows ?? []).filter((row) => /^copago por /.test(plain(row.label)));
const copayName = (row) => lower(row.label.replace(/^copago por /i, ''));
const copayPoint = (data, row) =>
  data.fromPdf(`${row.label}: en la Red Preferente ${row.inside}; fuera de la red ${row.outside}.`, [
    data.cite(row.page, row.quote, row.label),
  ]);

async function benefitAnswer(data, intent, message) {
  const benefits = await benefitsOf(data);
  if (!benefits.length) return null;
  const service = SERVICES.find((item) => item.key === intent.service);
  const stems = subjects(message);
  const found = service
    ? benefits.filter((item) => service.benefit.test(plain(item.name)))
    : benefits.filter((item) => mentions(item.name, stems));
  const exclusions = ofType(data, 'exclusion');
  // Solo una coincidencia específica permite decir «no cubierto»; una palabra en común, no.
  const {
    specific: excluded,
    ambiguous,
    asked,
  } = matchExclusions(message, exclusions, (clause) => mentions(clause.quote, stems));
  const related = exclusions.filter(
    (clause) => !excluded.includes(clause) && !ambiguous.includes(clause) && service?.clause.test(plain(clause.quote)),
  );
  const waiting = ofType(data, 'waiting_period').filter(
    (clause) => service?.clause.test(plain(clause.quote)) || mentions(clause.quote, stems),
  );
  const auth = requirement(data, /autorizacion previa.*antes de/);
  const authApplies = auth && service?.clause.test(plain(auth.quote));
  if (!service && !found.length && !excluded.length && !ambiguous.length && !waiting.length) return null;

  const first = found[0];
  const listed = joined(found.map((item) => `${lower(item.name)}${item.limit ? ` (${item.limit.text})` : ''}`));
  const conditions = first?.conditions.length && found.length === 1 ? ` ${sentence(first.conditions.join(' '))}` : '';
  // Beneficio que la cláusula deja a salvo, o que nombra justo lo excluido: cubre solo una parte.
  const partial =
    first &&
    (excluded.length
      ? found.some((item) => asked.some((ask) => ask.test(plain(item.name))))
      : related.some((clause) => /salvo[^.]*beneficio/.test(plain(clause.quote))));
  let label;
  let detail;
  if (excluded.length && !partial) {
    label = 'No cubierto';
    detail = `su póliza excluye esta situación. Dice: «${flat(excluded[0].quote)}»`;
  } else if (partial) {
    label = 'Cubierto parcialmente';
    detail = `su póliza incluye ${listed}, con esta exclusión: «${flat((excluded[0] ?? related[0]).quote)}».${conditions}`;
  } else if (ambiguous.length) {
    label = 'Pendiente de información';
    detail = `${first ? `su póliza incluye ${listed}, pero su pregunta` : 'su pregunta'} podría relacionarse con ${ambiguous.length === 1 ? 'la exclusión' : 'las exclusiones'} ${ambiguous
      .slice(0, 3)
      .map((c) => `«${flat(c.quote)}»`)
      .join(' ')}, requiere revisión.`;
  } else if (first?.optional) {
    label = 'Pendiente de información';
    detail = `su póliza ofrece ${listed} como opcional: solo aplica si pagó la prima adicional.${conditions}`;
  } else if (first && /sesion|cuant[ao]s/.test(plain(message)) && first.limit?.kind === 'count') {
    label = 'Cubierto';
    detail = `podría usar hasta ${first.limit.text} en ${lower(first.name)}.${usageText(first) || ' No tiene usos registrados en SegurIA.'}`;
  } else if (first) {
    label = 'Cubierto';
    // Preguntó por sesiones y el documento fija un monto, no una cantidad: se dice.
    const noCount =
      /sesion/.test(plain(message)) && found.every((item) => item.limit?.kind !== 'count')
        ? ' Su póliza no indica un número de sesiones.'
        : '';
    detail = `su póliza incluye ${listed}.${conditions}${noCount}`;
  } else {
    label = 'Pendiente de información';
    detail = `no encontré ${service?.label ?? 'ese servicio'} como beneficio específico en su póliza. Esto no significa que no esté cubierto: confírmelo con su aseguradora.`;
  }
  const text = `${label}: ${detail}`;

  return {
    route: 'coverage_ai',
    status: first || excluded.length || ambiguous.length || waiting.length ? 'answered' : 'insufficient_info',
    text,
    points: [
      ...excluded.map((clause) => data.fromClause(clause, `Exclusión: ${flat(clause.quote)}`)),
      ...ambiguous
        .slice(0, 3)
        .map((clause) => data.fromClause(clause, `Podría relacionarse, requiere revisión: ${flat(clause.quote)}`)),
      ...found.map((item) => benefitPoint(data, item)),
      ...copayRows(data)
        .filter((row) => COPAY_ROWS[intent.service]?.test(plain(row.label)))
        .map((row) => copayPoint(data, row)),
      ...waiting.map((clause) => data.fromClause(clause, `Período de espera — ${flat(clause.title)}`)),
      ...related.map((clause) => data.fromClause(clause, `Restricción: ${flat(clause.quote)}`)),
      authApplies &&
        data.fromClause(
          auth,
          intent.service === 'physio'
            ? `Si es una terapia prolongada, necesita autorización previa. ${flat(auth.quote)}`
            : `Autorización previa: ${flat(auth.quote)}`,
        ),
    ],
    needsConfirmation: first
      ? ['Además aplican el deducible y el coaseguro de su póliza, salvo que el beneficio diga lo contrario.']
      : [],
    module: MODULES.benefits,
    private: found.some((item) => item.usage?.used),
  };
}

// --------------------------------------------------------------------------- Exclusiones y esperas

function exclusionsAnswer(data, intent, message) {
  const exclusions = ofType(data, 'exclusion');
  if (!exclusions.length) return null;
  const waiting = ofType(data, 'waiting_period');
  const auth = requirement(data, /autorizacion previa.*antes de/);
  const service = SERVICES.find((item) => item.key === intent.service);
  const stems = subjects(message);
  const exclusionPoint = (clause) => data.fromClause(clause, `Exclusión: ${flat(clause.quote)}`);
  const waitingPoint = (clause) => data.fromClause(clause, `Período de espera — ${flat(clause.title)}`);

  if (service || stems.length) {
    const about = (clause) => service?.clause.test(plain(clause.quote)) || mentions(clause.quote, stems);
    const { specific, ambiguous } = matchExclusions(message, exclusions, about);
    const waits = waiting.filter(about);
    const subject = service?.label ?? 'ese tema';
    if (!specific.length && !ambiguous.length && !waits.length)
      return {
        route: 'exclusion_ai',
        status: 'insufficient_info',
        text: `Ninguna de las ${exclusions.length} exclusiones ni de los períodos de espera de su póliza nombra ${subject}. Eso no garantiza que esté cubierto: confírmelo con su aseguradora.`,
        points: [],
        needsConfirmation: ['Pida ver la lista completa escribiendo «¿Cuáles son las exclusiones?».'],
      };
    let text;
    if (specific.length)
      text = `No cubierto: su póliza excluye ${specific.length === 1 ? 'esta situación' : 'estas situaciones'}. Dice: ${specific.map((c) => `«${flat(c.quote)}»`).join(' ')}`;
    else if (ambiguous.length)
      text = `Pendiente de información: su pregunta podría relacionarse con ${ambiguous.length === 1 ? 'la exclusión' : 'las exclusiones'} ${ambiguous
        .slice(0, 3)
        .map((c) => `«${flat(c.quote)}»`)
        .join(' ')}, requiere revisión.`;
    else
      text = `No encontré una exclusión sobre ${subject}, pero sí un período de espera: ${waits.map((c) => flat(c.title)).join('; ')}.`;
    return {
      route: 'exclusion_ai',
      text,
      points: [
        ...specific.map(exclusionPoint),
        ...ambiguous
          .slice(0, 3)
          .map((c) => data.fromClause(c, `Podría relacionarse, requiere revisión: ${flat(c.quote)}`)),
        ...waits.map(waitingPoint),
      ],
    };
  }

  const penalty = auth && /reducir el pago en un (\d{1,3}) ?%/.exec(plain(auth.quote))?.[1];
  return {
    route: 'exclusion_ai',
    text: `Su póliza tiene ${exclusions.length} exclusiones (situaciones que no paga)${waiting.length ? ` y ${waiting.length} períodos de espera` : ''}.${penalty ? ` Además, si no pide autorización previa cuando corresponde, la aseguradora puede reducir el pago en un ${penalty} %.` : ''}`,
    points: [
      ...exclusions.map(exclusionPoint),
      ...waiting.map(waitingPoint),
      auth && data.fromClause(auth, `Restricción: ${flat(auth.quote)}`),
    ],
  };
}

function waitingAnswer(data, intent) {
  const waiting = ofType(data, 'waiting_period');
  if (!waiting.length) return null;
  const service = SERVICES.find((item) => item.key === intent.service);
  const own = service ? waiting.filter((clause) => service.clause.test(plain(clause.quote))) : [];
  const shown = own.length ? own : waiting;
  const list = shown.map((c) => flat(c.title)).join('; ');
  return {
    route: 'exclusion_ai',
    text: own.length
      ? `El período de espera es: ${list}.`
      : `${service ? `Su póliza no fija un período de espera propio para ${service.label}. ` : ''}Los períodos de espera son: ${list}.`,
    points: shown.map((clause) => data.fromClause(clause, `Período de espera — ${flat(clause.title)}`)),
  };
}

// ------------------------------------------------------------------------- Montos y conceptos

const DEFINITION_TERMS = { deductible: /^deducible$/, coinsurance: /^coaseguro$/, copay: /^copago$/ };
function definition(data, pattern) {
  const found = data.facts?.notes.definitions.find((item) => pattern.test(plain(item.term)));
  return found && data.fromNote(found, found.quote);
}

/** «Deducible: ₡ 150 000 en la Red Preferente y ₡ 250 000 fuera de la red». */
function pairOf(params, key, label) {
  const inside = factText(params[key].in);
  const outside = factText(params[key].out);
  if (!inside && !outside) return null;
  return {
    text:
      inside === outside
        ? `${label}: ${inside}`
        : `${label}: ${inside ?? 'no consta'} en la Red Preferente y ${outside ?? 'no consta'} fuera de la red`,
    facts: [params[key].in, params[key].out].filter((item) => factText(item)),
  };
}
const factPoint = (data, pair) =>
  pair &&
  data.fromPdf(`${pair.text}.`, [
    ...new Map(pair.facts.map((item) => [item.quote, data.cite(item.page, item.quote, item.label)])).values(),
  ]);

/** El chat no calcula: con un monto, entrega una frase y el módulo. */
const COST_REDIRECT = {
  route: 'cost_advisor',
  text: 'SeguroChat no calcula montos. En Estimar costos puede calcular cuánto pagaría usted y cuánto la aseguradora con las reglas de su póliza.',
  points: [],
  module: MODULES.costs,
};

async function moneyAnswer(data, intent) {
  if (intent.amount !== null) return COST_REDIRECT;
  if (!data.facts) return null;
  const params = data.facts.costs;
  const deductible = pairOf(params, 'deductible', 'Deducible anual por persona');
  const coinsurance = pairOf(params, 'coinsurance', 'Coaseguro (porcentaje a su cargo)');
  const cap = pairOf(params, 'coinsuranceCap', 'Tope de coaseguro por evento');
  const sum =
    params.sumInsured.status === 'identified'
      ? { text: `Suma máxima asegurada anual por persona: ${params.sumInsured.text}`, facts: [params.sumInsured] }
      : null;
  const copays = copayRows(data);
  if (!deductible && !coinsurance && !sum && !copays.length) return null;

  const done = (text, points, extra = {}) => ({
    route: 'cost_advisor',
    text,
    points,
    module: MODULES.costs,
    ...extra,
  });
  const copayList = copays.map((row) => `${copayName(row)}: ${row.inside}`).join('; ');

  if (intent.topic === 'compare') {
    const values = [
      copays.length && `sus copagos en la red son ${copayList}`,
      coinsurance && lower(coinsurance.text),
    ].filter(Boolean);
    return done(
      `El copago es un monto fijo que paga al recibir ciertos servicios; el coaseguro es un porcentaje del gasto cubierto que usted asume después del deducible.${values.length ? ` En su póliza, ${values.join('; ')}.` : ''}`,
      [
        definition(data, DEFINITION_TERMS.copay),
        definition(data, DEFINITION_TERMS.coinsurance),
        factPoint(data, coinsurance),
        ...copays.map((row) => copayPoint(data, row)),
      ],
    );
  }

  const service = SERVICES.find((item) => item.key === intent.service);
  if (service) {
    const own = params.services.filter((item) => service.benefit.test(plain(item.name)));
    const rows = copays.filter((row) =>
      intent.service === 'consult'
        ? /consulta/.test(plain(row.label))
        : service.benefit.test(plain(row.label)) || service.message.test(plain(row.label)),
    );
    const parts = own.map((item) => {
      const inside = factText(item.copay.in);
      return inside
        ? `copago de ${inside} en la Red Preferente para ${lower(item.name)}`
        : `${lower(item.name)} con límite ${item.limit?.text ?? 'no indicado'}`;
    });
    const outside = coinsurance && factText(params.coinsurance.out);
    // Sin copago ni límite propios, el titular son las reglas generales, en el orden en que se aplican.
    const general =
      own.every((item) => !factText(item.copay.in) && !item.limit?.text) && [deductible, coinsurance].filter(Boolean);
    if (intent.service === 'consult' && !own.length && rows.length)
      return done(
        `Copago en la Red Preferente: ${rows.map((row) => `${copayName(row)} ${row.inside}`).join('; ')}. Fuera de la red: ${rows[0].outside}.`,
        rows.map((row) => copayPoint(data, row)),
        { needsConfirmation: ['Para calcular su caso use Estimar costos.'] },
      );
    return done(
      own.length && general?.length
        ? `Para ${service.label}, se aplica primero el deducible y luego el coaseguro. ${general.map((pair) => pair.text).join('. ')}.`
        : own.length
          ? `Para ${service.label}, su póliza indica: ${joined(parts)}.${outside ? ` Fuera de la red se reembolsa con coaseguro del ${outside} después del deducible.` : ''}`
          : `Su póliza no fija un valor propio para ${service.label}; aplican el deducible y el coaseguro generales.`,
      [
        ...rows.map((row) => copayPoint(data, row)),
        ...own.map((item) =>
          data.fromPdf(`${item.name}: ${item.limit?.text ?? 'sin límite indicado'}.`, [
            data.cite(item.page, item.quote, item.name, 'Beneficios'),
          ]),
        ),
        factPoint(data, deductible),
        factPoint(data, coinsurance),
      ],
      { needsConfirmation: ['Para calcular su caso use Estimar costos.'] },
    );
  }

  const single = {
    deductible: [deductible, DEFINITION_TERMS.deductible],
    coinsurance: [coinsurance, DEFINITION_TERMS.coinsurance],
    cap: [cap],
    sum: [sum],
  }[intent.topic];
  if (single?.[0]) {
    const [pair, term] = single;
    return done(`${pair.text}.`, [factPoint(data, pair), term && definition(data, term)]);
  }
  if (intent.topic === 'copay' && copays.length)
    return done(`Sus copagos en la Red Preferente son: ${copayList}.`, [
      ...copays.map((row) => copayPoint(data, row)),
      definition(data, DEFINITION_TERMS.copay),
    ]);

  const values = [deductible, coinsurance, cap, sum].filter(Boolean);
  return done(
    `Usted paga primero el deducible y luego su parte del gasto. ${values.map((pair) => pair.text).join('. ')}. Para calcular un caso concreto use Estimar costos.`,
    [...values.map((pair) => factPoint(data, pair)), ...copays.map((row) => copayPoint(data, row))],
  );
}

function conceptAnswer(data, intent) {
  const found = data.facts?.notes.definitions.find((item) => plain(item.term).startsWith(intent.topic));
  if (!found) return null;
  return { route: 'general', text: found.quote, points: [data.fromNote(found, found.quote)] };
}

// ------------------------------------------------------------------- Autorización y trámites

function authorizationAnswer(data, intent, message) {
  const rule = requirement(data, /autorizacion previa.*antes de/);
  if (!rule) return null;
  const list = /antes de ([^.]+)\./i.exec(flat(rule.quote))?.[1];
  const exempt = list ? ` Su póliza la exige antes de: ${list}.` : '';
  const penalty = /reducir el pago en un (\d{1,3}) ?%/.exec(plain(rule.quote))?.[1];
  const lead = /(\d+) dias habiles/.exec(plain(rule.quote))?.[1];
  const service = SERVICES.find((item) => item.key === intent.service);
  const own = service
    ? (data.facts.overview.benefits ?? []).filter((item) => service.benefit.test(plain(item.name)))
    : [];
  const orders = own.flatMap((item) =>
    item.conditions
      .flatMap((condition) => condition.split(';'))
      .filter((part) => /orden medica|referencia|autorizacion/.test(plain(part)))
      .map((part) => `${lower(item.name)}: ${lower(sentence(part))}`),
  );
  const image = /resonancia|\btac\b|tomografia/.test(plain(message));
  // Solo se afirma que se exige cuando la propia regla nombra el servicio.
  const named = image || (service && intent.service !== 'consult' && service.clause.test(plain(list ?? '')));
  let text;
  if (!service) text = `Su póliza exige autorización previa en ciertos casos.${exempt}`;
  else if (named)
    text = `Sí: ${image ? 'las resonancias y tomografías (TAC)' : service.label} requiere${image ? 'n' : ''} autorización previa${lead ? ` al menos ${lead} días hábiles antes` : ''}.${penalty ? ` Sin ella, la aseguradora puede reducir el pago en un ${penalty} %.` : ''}`;
  else
    text = `Su póliza no menciona ${service.label} entre los casos que exigen autorización previa; eso no permite asegurar que no se requiera, así que confírmelo con su aseguradora.${exempt}`;
  if (orders.length) text += ` Además, en ${orders.join(' ')}`;
  return {
    route: 'claim_assistant',
    status: !service || named ? 'answered' : 'insufficient_info',
    text,
    points: [data.fromClause(rule), ...own.map((item) => benefitPoint(data, item))],
    needsConfirmation: ['La aseguradora decide si autoriza; pida la autorización antes de recibir el servicio.'],
    module: MODULES.preanalysis,
  };
}

function contactsText(data) {
  return (data.facts?.notes.contacts ?? []).map((row) => ({
    text: `${row.cells[0]}: ${row.cells[1]}`,
    point: data.fromNote(row, `${row.cells[0]}: ${row.cells[1]}.`),
  }));
}

/** Cómo funciona un reembolso (y una preautorización), según su póliza. */
function claimHowTo(data) {
  const claim = requirement(data, /dentro de los \d+ dias/);
  const response = requirement(data, /respondera en un plazo/);
  const auth = requirement(data, /autorizacion previa.*antes de/);
  const documents = reimbursementDocuments(data);
  const days = claim && /dentro de los (\d+) dias/.exec(plain(claim.quote))[1];
  const lead = auth && /(\d+) dias habiles/.exec(plain(auth.quote))?.[1];
  const business = response && /(\d+) dias habiles/.exec(plain(response.quote))?.[1];
  const found = contactsText(data);
  const steps = [
    days &&
      `Reembolso (servicios fuera de la red): usted paga, junta los documentos y los presenta dentro de ${days} días naturales desde la atención.`,
    documents.length && `Son ${documents.length} documentos: ${numbered(documents.map((d) => d.title))}.`,
    business && `La aseguradora responde en máximo ${business} días hábiles después de recibirlos todos.`,
    lead && `Preautorización: solicítela al menos ${lead} días hábiles antes del servicio.`,
  ].filter(Boolean);
  if (!steps.length) return null;
  return {
    route: 'claim_assistant',
    text: steps.join(' '),
    points: [
      claim && data.fromClause(claim),
      ...documents.map((d) => data.fromClause(d.clause, sentence(d.title))),
      response && data.fromClause(response),
      auth && data.fromClause(auth),
      ...found.map((item) => item.point),
    ],
    notFound: [
      `Su póliza no indica por qué canal ni con qué formulario se solicita la preautorización. Pregúntelo a la aseguradora${found.length ? ` (${found.map((item) => item.text).join('; ')})` : ''}.`,
    ],
    module: MODULES.claims,
  };
}

function howToUse(data) {
  const carnet = requirement(data, /carnet/);
  const auth = requirement(data, /autorizacion previa.*antes de/);
  const emergency = requirement(data, /emergencia.*\d+ horas/);
  const claim = requirement(data, /dentro de los \d+ dias/);
  const steps = [
    carnet && 'En la red, presente su carnet de identificación en cada servicio.',
    auth &&
      `Antes de ${/antes de cirugias/.test(plain(auth.quote)) ? 'cirugías, imágenes, hospitalizaciones o terapias prolongadas' : 'ciertos procedimientos'}, pida autorización previa.`,
    emergency &&
      `En una emergencia, avise dentro de las ${/(\d+) horas/.exec(plain(emergency.quote))[1]} horas siguientes.`,
    claim &&
      `Si se atiende fuera de la red, pague y pida el reembolso dentro de ${/dentro de los (\d+) dias/.exec(plain(claim.quote))[1]} días.`,
  ].filter(Boolean);
  if (!steps.length) return null;
  return {
    route: 'claim_assistant',
    text: `Así usa su seguro: ${steps.map((step, index) => `${index + 1}) ${step}`).join(' ')}`,
    points: [carnet, auth, emergency, claim].filter(Boolean).map((clause) => data.fromClause(clause)),
    module: MODULES.preanalysis,
  };
}

/** Requisitos del contrato; revisar qué falta en un expediente es de Mis documentos. */
function documentsAnswer(data, intent, message) {
  if (/falta|expediente/.test(plain(message)))
    return {
      route: 'document_check',
      text: 'SeguroChat no revisa expedientes. En Mis documentos puede ver qué falta en cada trámite.',
      points: [],
      module: MODULES.documents,
    };
  const documents = reimbursementDocuments(data);
  if (!documents.length) return null;
  return {
    route: 'document_check',
    text: `Para un reembolso se piden ${documents.length} documentos: ${numbered(documents.map((d) => d.title))}.`,
    points: documents.map((d) => data.fromClause(d.clause, sentence(d.title))),
    module: MODULES.claims,
  };
}

// ---------------------------------------------------------------------------------- Registros

const personal = (statement) => ({ statement, basis: 'personal', citations: [] });

/** Montos ya registrados en los trámites de la cuenta; los gastos se analizan en Mis finanzas. */
async function financeAnswer(data, intent, message) {
  const asked = plain(message);
  const redirect = {
    route: 'financial_insights',
    text: 'SeguroChat no analiza sus gastos. En Mis finanzas puede verlos por período y categoría.',
    points: [],
    module: MODULES.finance,
  };
  if (/gast/.test(asked) && !/reembols|recib|recuper|pendient/.test(asked)) return redirect;
  const [totals, summary] = await Promise.all([claims.summary(data.ctx), finance.summary(data.ctx)]);
  if (!totals.totalCount)
    return {
      route: 'financial_insights',
      text: 'No tiene trámites de reembolso registrados en SegurIA, así que no hay montos recibidos ni pendientes.',
      points: [],
      module: MODULES.claims,
      private: true,
    };
  if (!summary.balances.length)
    return {
      route: 'financial_insights',
      text: 'No tiene trámites vigentes con montos en SegurIA: los borradores que descartó no cuentan.',
      points: [],
      module: MODULES.claims,
      private: true,
    };
  const points = [personal(`Trámites registrados: ${totals.totalCount}.`)];
  const sentences = [];
  for (const row of summary.balances) {
    const value = (field) => amount(row[field], row.currency);
    const approved = totals.byCurrency.find((item) => item.currency === row.currency)?.approvedPending ?? '0.00';
    const formula = `solicitado ${value('requested')} − recibido ${value('received')} − no reconocido ${value('unrecognized')}`;
    const rule = 'trámite por trámite; los cerrados no dejan saldo';
    sentences.push(
      `ha recibido ${value('received')}. Aprobado pendiente de pago: ${amount(approved, row.currency)}. Su saldo pendiente en trámites presentados es ${value('pendingBalance')} (${formula}, ${rule})${Number(row.notPresented) > 0 ? `. Aparte, pendiente de presentar: ${value('notPresented')}` : ''}`,
    );
    points.push(
      personal(`Solicitado en trámites presentados: ${value('requested')}.`),
      personal(`Recibido: ${value('received')}.`),
      personal(`Aprobado pendiente de pago (aprobado − recibido): ${amount(approved, row.currency)}.`),
      personal(`No reconocido (estimado): ${value('unrecognized')}.`),
      personal(`Saldo pendiente (${formula}, ${rule}): ${value('pendingBalance')}.`),
      personal(`Pendiente de presentar (solicitado en borradores): ${value('notPresented')}.`),
    );
  }
  return {
    route: 'financial_insights',
    text: `En todos sus trámites registrados ${sentences.join('; ')}.${/gast/.test(asked) ? ' El análisis de sus gastos está en Mis finanzas.' : ''}`,
    points,
    needsConfirmation: ['Son los datos registrados en SegurIA, no un estado de cuenta oficial de la aseguradora.'],
    module: /gast/.test(asked) ? MODULES.finance : MODULES.claims,
    private: true,
  };
}

/** El directorio vive en Red de atención; aquí solo la red que nombra el contrato. */
function networkAnswer(data) {
  const network = data.facts?.notes.network;
  const name = network?.cells[1];
  return {
    route: 'general',
    text: `Los proveedores se consultan en Red de atención.${name ? ` Según su póliza, la red es: ${name}.` : ''}`,
    points: name ? [data.fromNote(network, `${network.cells[0]}: ${name}.`)] : [],
    module: MODULES.network,
  };
}

const HANDLERS = {
  authorization: authorizationAnswer,
  benefit: benefitAnswer,
  claim_howto: claimHowTo,
  concept: conceptAnswer,
  coverage: (data, intent, message) =>
    subjects(message).length ? benefitAnswer(data, intent, message) : coverageAll(data),
  documents: documentsAnswer,
  exclusions: exclusionsAnswer,
  finance: financeAnswer,
  how_to_use: howToUse,
  money: moneyAnswer,
  network: networkAnswer,
  waiting: waitingAnswer,
};

/** Qué se consultó, sin nombres técnicos. */
function activityOf(answer, data) {
  const labels = [];
  if (answer.points.some((point) => point.citations.length))
    labels.push(
      data.stored.source === 'analysis' ? 'Consultó los datos guardados de su póliza' : 'Leyó el PDF de su póliza',
    );
  if (answer.points.some((point) => point.basis === 'personal')) labels.push('Consultó sus trámites registrados');
  return labels.map((label) => ({ agent: 'seguro_chat', tool: 'consultar_datos_guardados', label }));
}

/**
 * @returns {Promise<object|null>} la respuesta completa del asistente, o null si el mensaje no se
 * reconoce o no hay datos exactos: entonces sigue por el motor de agentes, como siempre.
 */
/** Los cinco casos concretos (scenario-answers): frase del PDF, con sección y página. */
async function scenarioAnswer(ctx, version, message) {
  if (String(message).length > 300 || requestsPrivateDisclosure(message)) return null;
  // Solo se lee el PDF si la pregunta puede ser uno de los casos.
  if (!answerScenario(message, [])) return null;
  const { pages } = await reader.readPolicyPages(ctx, version.policyId, version.versionId);
  const found = answerScenario(message, pages);
  const data = await loadContext(ctx, version);
  return {
    data,
    answer: {
      route: 'exclusion_ai',
      status: found.status,
      text: found.text,
      points: found.sources.map((source) => data.fromPdf(source.quote, [data.cite(source.page, source.quote)])),
    },
  };
}

const SURGERY_WORDS = /^(cirugi|progra|operac|operar)/; // raíces de seis letras

/**
 * «¿Me cubre una cirugía programada?», sin nombrar cuál: lo que la póliza dice de cirugía y, aparte,
 * las cirugías concretas que excluye, cada una con su página. No se insinúa que la suya sea una.
 */
function generalSurgeryAnswer(data, intent, message) {
  if (intent.service !== 'surgery' || !['benefit', 'coverage'].includes(intent.intent)) return null;
  if (subjects(message).some((stem) => !SURGERY_WORDS.test(stem))) return null;
  const coverage = ofType(data, 'coverage').find((clause) => /^cirugia\b/.test(plain(clause.quote)));
  if (!coverage) return null;
  const excluded = ofType(data, 'exclusion')
    .map((clause) => ({ clause, name: /cirug[ií]a (estética|bariátrica|refractiva)/i.exec(flat(clause.quote)) }))
    .filter((item) => item.name);
  const listed = excluded.map(({ clause, name }) => `${name[1].toLowerCase()} (página ${clause.pageNumber})`);
  return {
    route: 'coverage_ai',
    text: `Según la página ${coverage.pageNumber}, la póliza dice sobre cirugía: «${flat(coverage.quote)}».${listed.length ? ` Algunas cirugías concretas están excluidas: ${joined(listed)}; confirme si la suya es una de ellas.` : ''} La aprobación corresponde a la aseguradora.`,
    points: [
      data.fromClause(coverage),
      ...excluded.map(({ clause }) => data.fromClause(clause, `Exclusión: ${flat(clause.quote)}`)),
    ],
  };
}

async function intentAnswer(ctx, version, message, previousUserMessages) {
  const intent = detectIntent(message, previousUserMessages);
  if (!intent) return null;
  const data = await loadContext(ctx, version);
  const answer = generalSurgeryAnswer(data, intent, message) ?? (await HANDLERS[intent.intent](data, intent, message));
  return answer && { data, answer };
}

async function answerFromData(ctx, { version, message, previousUserMessages = [] }) {
  const resolved =
    (await scenarioAnswer(ctx, version, message)) ?? (await intentAnswer(ctx, version, message, previousUserMessages));
  if (!resolved) return null;
  const { data, answer } = resolved;

  const points = answer.points.filter(Boolean);
  const notices = [...new Set(answer.needsConfirmation ?? [])];
  if (points.some((point) => point.basis === 'contract_pending'))
    notices.push(`Hay datos marcados como «${PENDING_LABEL}»: confirme el análisis de su póliza.`);
  if (requestsGuaranteedPayout(message)) notices.push(NO_GUARANTEE_NOTICE);

  return {
    status: answer.status ?? 'answered',
    mode: 'none',
    route: answer.route,
    text: answer.text,
    result: { points, notFound: answer.notFound ?? [], needsConfirmation: notices },
    activity: activityOf({ points }, data),
    disclaimer: DISCLAIMER,
    ...(answer.module && { module: answer.module }),
    ...(answer.private && { private: true }),
  };
}

/** La pregunta no nombra un tema concreto: pide la lista completa. */
const isGeneralQuestion = (message) => {
  const intent = detectIntent(message);
  return intent && !intent.service && !subjects(message).length ? intent.intent : null;
};

module.exports = { answerFromData, isGeneralQuestion };
