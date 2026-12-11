// Preanálisis de cobertura: aplica a UNA situación concreta lo que el PDF de la póliza ya dice
// (beneficios, exclusiones, autorización previa, documentos, red y plazos). Lectura local y
// determinista: no llama a ningún modelo, no guarda nada y no aprueba ni rechaza nada.
// Cada afirmación lleva su página y su cita literal; lo que el documento no dice se declara así:
// ausencia de información no es ausencia de cobertura.
const { readClauses } = require('./deterministic-reader');
const { buildBenefitOverview } = require('./benefit-overview');
const { readCostParameters } = require('./cost-parameters');
const { quoteMatches, stripAccents } = require('./text-safety');

const plain = (value) => stripAccents(String(value).toLowerCase()).replace(/\s+/g, ' ').trim();
const flat = (value) => String(value).replace(/\s+/g, ' ').trim();
const capitalize = (value) => value.charAt(0).toUpperCase() + value.slice(1);
const slug = (value) =>
  plain(value)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const STOP = new Set(['por', 'con', 'del', 'las', 'los', 'para', 'una', 'uno', 'sus', 'que', 'sin']);
// Palabras que no identifican un servicio: «consulta médica» no se parece a toda consulta del documento.
const GENERIC = new Set([
  'servicio',
  'consulta',
  'atencion',
  'medica',
  'medico',
  'tratamiento',
  'general',
  'gastos',
  'seguro',
]);
const stemsOf = (value) =>
  plain(value)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2 && !STOP.has(word))
    .map((word) => word.slice(0, 6));
const significant = (value) =>
  plain(value)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 3 && !STOP.has(word) && !GENERIC.has(word))
    .map((word) => word.slice(0, 6));

const AUTH = /autorizaci[oó]n previa/i;
const crc = (cents, currency) =>
  new Intl.NumberFormat('es-CR', { style: 'currency', currency: currency ?? 'CRC', maximumFractionDigits: 0 })
    .format(cents / 100)
    .replace(/\u00a0/g, ' ');

const STAGES = new Set(['before', 'after', 'authorization']);
const DAY = 86_400_000;
const shown = (value) => value.split('-').reverse().join('/');
const iso = (date) => date.toISOString().slice(0, 10);
const parseDay = (value) => new Date(`${value}T00:00:00Z`);
const addDays = (value, days) => iso(new Date(parseDay(value).getTime() + days * DAY));
function minusBusinessDays(value, count) {
  let date = parseDay(value);
  let left = count;
  while (left > 0) {
    date = new Date(date.getTime() - DAY);
    if (![0, 6].includes(date.getUTCDay())) left -= 1;
  }
  return iso(date);
}

/** Servicios que puede elegir la persona: los de la tabla de beneficios y los que el documento nombra para autorización previa. */
function listServices(pages) {
  const overview = buildBenefitOverview(pages);
  const services = overview.benefits.map((item) => ({
    key: item.key,
    label: item.name,
    source: 'benefit',
    page: item.page,
    optional: item.optional,
  }));
  const clauses = readClauses(pages, { rows: true });
  for (const clause of clauses) {
    const match = AUTH.test(clause.quote) && /antes de\s+([^.]+)\./i.exec(flat(clause.quote));
    if (!match) continue;
    for (const raw of match[1].split(/,| y /).map(flat).filter(Boolean)) {
      const label = capitalize(raw);
      if (!services.some((item) => slug(item.label) === slug(label)))
        services.push({
          key: `auth-${slug(label)}`,
          label,
          source: 'authorization',
          page: clause.pageNumber,
          optional: false,
        });
    }
  }
  return { services, overview, clauses };
}

const KEYWORDS = [
  [/formulario/, ['formulario', 'reclamo', 'solicitud']],
  [/factura/, ['factura', 'recibo']],
  [/informe m[eé]dico|diagn[oó]stico/, ['informe', 'diagnostico', 'epicrisis']],
  [/orden|receta/, ['orden', 'receta']],
  [/resultado|examen/, ['resultado', 'examen', 'laboratorio']],
];

/** Posible coincidencia por el nombre del archivo: no hay un tipo de documento registrado. */
function onFile(title, documents) {
  const words = KEYWORDS.filter(([pattern]) => pattern.test(plain(title))).flatMap(([, list]) => list);
  return documents
    .filter((doc) => words.some((word) => plain(doc.filename).includes(word)))
    .map((doc) => ({ id: doc.id, filename: doc.filename }));
}

function buildPreanalysis({ pages, version = {}, situation, documents = [] }) {
  if (!STAGES.has(situation.stage)) throw new Error('Etapa no admitida');
  const { services, overview, clauses } = listServices(pages);
  const costParams = readCostParameters(pages, version);
  const text = new Map(pages.map((page) => [page.pageNumber, page.text]));
  const cite = (page, quote) => (quoteMatches(text.get(page) ?? '', quote) ? { page, quote: flat(quote) } : null);
  const citesFor = (...items) => items.filter(Boolean);

  const chosen = services.find((item) => item.key === situation.serviceKey) ?? null;
  const name = chosen?.label ?? flat(situation.serviceText ?? '');
  const keys = significant(name);
  const hits = (haystack) => keys.length > 0 && keys.some((key) => stemsOf(haystack).includes(key));
  const abstentions = [];

  // ¿Contemplado? (CoverageAI): beneficio específico, mención en otro beneficio o ausencia de información.
  const direct = overview.benefits.find(
    (item) => item.key === chosen?.key || (keys.length > 0 && keys.every((key) => stemsOf(item.name).includes(key))),
  );
  const related = overview.benefits.filter(
    (item) => item !== direct && hits(`${item.conditions.join(' ')} ${item.quote}`),
  );
  const coverage = { status: 'not_specific', benefit: null, related: [], statement: '', citations: [] };
  if (direct) {
    coverage.status = 'listed';
    coverage.benefit = {
      key: direct.key,
      name: direct.name,
      page: direct.page,
      limit: direct.limit?.text ?? null,
      conditions: direct.conditions,
    };
    coverage.statement = `«${direct.name}» figura como beneficio en su póliza${direct.limit ? `: ${direct.limit.text}` : ''}.`;
    coverage.citations = citesFor(cite(direct.page, direct.quote));
  } else if (related.length > 0) {
    coverage.status = 'related';
    coverage.related = related.map((item) => ({ key: item.key, name: item.name, page: item.page }));
    coverage.statement = `«${name}» no consta como beneficio específico en su póliza. Sin embargo, el beneficio «${related[0].name}» lo menciona (página ${related[0].page}). La aseguradora determina si su caso está cubierto.`;
    coverage.citations = related.map((item) => cite(item.page, item.quote)).filter(Boolean);
  } else {
    coverage.statement = `«${name}» no consta como beneficio específico en su póliza. Esto no significa que no esté cubierto: confirme con su aseguradora.`;
    abstentions.push('El documento no nombra este servicio entre sus beneficios.');
  }

  // Restricciones y exclusiones (ExclusionAI): las que mencionan el servicio y las condiciones de su beneficio.
  const matched = (type) =>
    clauses
      .filter((clause) => clause.clauseType === type && hits(clause.quote))
      .map((clause) => ({
        title: flat(clause.title ?? clause.quote),
        ...cite(clause.pageNumber, clause.quote),
        sectionRef: clause.sectionRef,
      }))
      .filter((item) => item.page);
  const exclusions = matched('exclusion');
  const waiting = matched('waiting_period');
  const benefitConditions = [direct, ...related]
    .filter(Boolean)
    .flatMap((item) =>
      [...(item.limit ? [`Límite: ${item.limit.text}`] : []), ...item.conditions].map((condition) => ({
        title: `${item.name}: ${condition}`,
        ...cite(item.page, item.quote),
      })),
    )
    .filter((item) => item.page);
  const exclusionTotal = clauses.filter((clause) => clause.clauseType === 'exclusion');
  const restrictions = {
    exclusions,
    waitingPeriods: waiting,
    benefitConditions,
    note:
      exclusions.length === 0
        ? 'Ninguna exclusión del documento menciona expresamente este servicio. Revise la lista completa de exclusiones de su póliza.'
        : 'Estas exclusiones mencionan su servicio; la aseguradora determina si aplican a su caso.',
    exclusionsListed: exclusionTotal.length,
    exclusionsPage: exclusionTotal[0]?.pageNumber ?? null,
  };

  // Autorización previa y referencia médica.
  const authClauses = clauses.filter(
    (clause) => clause.clauseType === 'requirement' && AUTH.test(clause.quote) && /antes de/i.test(clause.quote),
  );
  const rule = authClauses[0] ?? null;
  const lead = rule ? /(\d+)\s+d[ií]as\s+h[aá]biles/i.exec(rule.quote)?.[1] : null;
  const penalty = rule ? /reducir el pago en un\s+(\d{1,3})\s*%/i.exec(rule.quote)?.[1] : null;
  const named = rule ? hits(/antes de\s+([^.]+)\./i.exec(flat(rule.quote))?.[1] ?? '') : false;
  const rowMention = [direct, ...related]
    .filter(Boolean)
    .find((item) => AUTH.test(`${item.conditions.join(' ')} ${item.quote}`));
  const authorization = {
    status: 'not_stated',
    statement: '',
    leadDays: lead ? Number(lead) : null,
    reductionPercent: penalty ? Number(penalty) : null,
    citations: [],
  };
  if (named || rowMention) {
    authorization.status = 'required';
    authorization.statement = rule
      ? `Sí: su documento indica que debe solicitar autorización previa${lead ? ` al menos ${lead} días hábiles antes` : ''} de este servicio.${penalty ? ` Si no se solicita, la aseguradora puede reducir el pago en un ${penalty} %.` : ''}`
      : 'Su documento indica que este servicio requiere autorización previa.';
    authorization.citations = citesFor(
      rule && named ? cite(rule.pageNumber, rule.quote) : null,
      rowMention ? cite(rowMention.page, rowMention.quote) : null,
    );
  } else if (rule) {
    authorization.status = 'general';
    authorization.statement = `Su documento exige autorización previa para ciertos procedimientos y no menciona expresamente este servicio. Consulte a su aseguradora si lo requiere.`;
    authorization.citations = citesFor(cite(rule.pageNumber, rule.quote));
  } else {
    authorization.statement =
      'El documento no indica si este servicio requiere autorización previa. Consúltelo con su aseguradora.';
    abstentions.push('El documento no menciona la autorización previa.');
  }
  const referralSources = [direct, ...related]
    .filter(Boolean)
    .filter((item) => /orden m[eé]dica|referencia|receta/i.test(item.conditions.join(' ')));
  const referral = {
    status: referralSources.length ? 'stated' : 'not_stated',
    statements: referralSources
      .flatMap((item) =>
        item.conditions
          .filter((condition) => /orden m[eé]dica|referencia|receta/i.test(condition))
          .map((condition) => ({ text: condition, ...cite(item.page, item.quote) })),
      )
      .filter((item) => item.page),
  };
  if (referral.status === 'not_stated')
    abstentions.push('El documento no indica si este servicio requiere referencia u orden médica.');
  authorization.referral = referral;

  // Documentos (DocumentCheck) y plazos del reclamo.
  const requirements = clauses.filter((clause) => clause.clauseType === 'requirement');
  const claimDocs = requirements
    .filter((clause) => /reclamo|reembolso/i.test(clause.sectionRef ?? '') && /^\d+\.\d+\s/.test(clause.quote))
    .map((clause) => {
      const title = flat(clause.quote.replace(/^\d+\.\d+\s+/, '')).replace(/\.$/, '');
      const files = onFile(title, documents);
      return {
        title,
        ...cite(clause.pageNumber, clause.quote),
        onFile: files,
        status: files.length ? 'possible_on_file' : 'missing',
      };
    })
    .filter((item) => item.page);
  const deadlineClause = requirements.find(
    (clause) => /dentro de los\s+\d+\s+d[ií]as/i.test(clause.quote) && /documentos/i.test(clause.quote),
  );
  const responseClause = requirements.find((clause) => /responder[aá] en un plazo/i.test(clause.quote));
  const claimDays = deadlineClause ? Number(/dentro de los\s+(\d+)\s+d[ií]as/i.exec(deadlineClause.quote)[1]) : null;
  const responseDays = responseClause
    ? Number(/(\d+)\s+d[ií]as h[aá]biles/i.exec(responseClause.quote)?.[1] ?? NaN)
    : NaN;
  const documentsSection = {
    forReimbursement: claimDocs,
    forAuthorization: [],
    note: documents.length
      ? 'La coincidencia con Mis documentos se hace por el nombre del archivo: confírmela antes de presentarlos.'
      : 'No hay documentos suyos en Mis documentos que coincidan.',
  };
  if (referral.status === 'stated')
    documentsSection.forAuthorization.push({
      title: 'Orden médica',
      ...referral.statements[0],
      onFile: onFile('orden', documents),
      status: onFile('orden', documents).length ? 'possible_on_file' : 'missing',
    });
  if (claimDocs.length === 0)
    abstentions.push('El documento no detalla los documentos que debe presentar para un reembolso.');
  abstentions.push('El documento no detalla qué documentos presentar para solicitar la autorización previa.');
  if (!claimDocs.length) documentsSection.note = 'El documento no detalla los documentos del reclamo.';

  // Pagos: directo o reembolso según la red.
  const side = (key) => {
    const own = costParams.services.find((item) => item.key === direct?.key);
    const parts = [];
    const quotes = [];
    const add = (fact, label, kind) => {
      if (!fact || !['identified', 'zero_explicit'].includes(fact.status)) return;
      parts.push(
        `${label} ${kind === 'money' ? crc(fact.value, fact.currency ?? costParams.currency) : `${fact.value} %`}`,
      );
      quotes.push(cite(fact.page, fact.quote));
    };
    add(costParams.deductible[key], 'deducible', 'money');
    add(costParams.coinsurance[key], 'coaseguro', 'percent');
    if (own) add(own.copay[key], 'copago', 'money');
    return { parts, citations: quotes.filter(Boolean) };
  };
  const inside = side('in');
  const outside = side('out');
  const carnet = requirements.find((clause) => /carnet/i.test(clause.quote));
  const payments = {
    network: costParams.hasNetworks,
    inNetwork: {
      title: 'Dentro de la red · pago directo',
      statement: `Se atiende con un proveedor de la red de su póliza${carnet ? ' y presenta su carnet de identificación' : ''}${inside.parts.length ? `. Según su póliza: ${inside.parts.join(', ')}.` : '.'}`,
      citations: [...inside.citations, ...citesFor(carnet && cite(carnet.pageNumber, carnet.quote))],
    },
    outOfNetwork: {
      title: 'Fuera de la red · reembolso',
      statement: `Con un proveedor fuera de la red el servicio se reembolsa: debe presentar el reclamo${claimDays ? ` dentro de ${claimDays} días naturales` : ''}${outside.parts.length ? `. Según su póliza: ${outside.parts.join(', ')}.` : '.'}`,
      citations: [
        ...outside.citations,
        ...citesFor(deadlineClause && cite(deadlineClause.pageNumber, deadlineClause.quote)),
      ],
    },
  };
  if (!costParams.hasNetworks) {
    abstentions.push('El documento no distingue claramente entre servicios dentro y fuera de la red.');
    payments.inNetwork.statement =
      'El documento no distingue entre pago directo y reembolso según la red. Confírmelo con su aseguradora.';
    payments.outOfNetwork.statement = payments.inNetwork.statement;
  }

  // Plazos y pasos (ClaimAssistant organiza lo anterior según la etapa).
  const emergency = /emergenc|urgenc/.test(plain(`${name} ${situation.text ?? ''}`));
  const noticeClause = emergency
    ? requirements.find(
        (clause) => /aviso de toda emergencia|dar aviso/i.test(plain(clause.quote)) && /\d+\s+horas/.test(clause.quote),
      )
    : null;
  const date = situation.serviceDate;
  const deadlines = [];
  if (authorization.status === 'required' && lead && rule && situation.stage !== 'after')
    deadlines.push({
      label: 'Solicitar la autorización previa',
      text: `Al menos ${lead} días hábiles antes del servicio${situation.stage !== 'after' ? ` (a más tardar el ${shown(minusBusinessDays(date, Number(lead)))} para la fecha indicada, sin considerar feriados)` : ''}.`,
      ...cite(rule.pageNumber, rule.quote),
    });
  if (deadlineClause && claimDays)
    deadlines.push({
      label: 'Presentar el reclamo de reembolso',
      text: `Dentro de ${claimDays} días naturales posteriores a la fecha del servicio (hasta el ${shown(addDays(date, claimDays))} para la fecha indicada). Aplica a servicios fuera de la red.`,
      ...cite(deadlineClause.pageNumber, deadlineClause.quote),
    });
  if (responseClause && Number.isFinite(responseDays))
    deadlines.push({
      label: 'Respuesta de la aseguradora',
      text: `Máximo ${responseDays} días hábiles después de recibir todos los documentos; si pide información adicional, el plazo se suspende.`,
      ...cite(responseClause.pageNumber, responseClause.quote),
    });
  if (noticeClause)
    deadlines.push({
      label: 'Aviso de emergencia',
      text: 'Dentro de las 48 horas siguientes.',
      ...cite(noticeClause.pageNumber, noticeClause.quote),
    });
  for (const item of waiting)
    deadlines.push({ label: 'Período de espera', text: item.title, page: item.page, quote: item.quote });

  const steps = [];
  const step = (text, source) => steps.push({ ...(source ?? {}), text });
  const refStep = referral.statements[0];
  const claimQuote = deadlineClause && cite(deadlineClause.pageNumber, deadlineClause.quote);
  const responseQuote = responseClause && cite(responseClause.pageNumber, responseClause.quote);
  if (situation.stage === 'after') {
    if (claimDocs.length)
      step(
        `Si usó un proveedor fuera de la red, reúna los documentos del reclamo: ${claimDocs.map((item) => item.title.toLowerCase()).join('; ')}.`,
        claimDocs[0],
      );
    if (claimDays)
      step(
        `Preséntelos dentro de ${claimDays} días naturales posteriores a la fecha del servicio (hasta el ${shown(addDays(date, claimDays))}).`,
        claimQuote,
      );
    if (Number.isFinite(responseDays))
      step(
        `Espere la respuesta de la aseguradora: máximo ${responseDays} días hábiles después de recibir todos los documentos.`,
        responseQuote,
      );
    if (authorization.status === 'required' && penalty && rule)
      step(
        `Si no solicitó la autorización previa, la aseguradora puede reducir el pago en un ${penalty} %. Consúltele cómo proceder.`,
        cite(rule.pageNumber, rule.quote),
      );
    if (noticeClause)
      step(
        'Si fue una emergencia, dé aviso dentro de las 48 horas siguientes.',
        cite(noticeClause.pageNumber, noticeClause.quote),
      );
  } else {
    if (refStep)
      step('Obtenga la orden médica de su médico: su documento la menciona en las condiciones del beneficio.', refStep);
    if (authorization.status === 'required' && rule)
      step(
        `Solicite la autorización previa a su aseguradora${lead ? ` al menos ${lead} días hábiles antes del servicio` : ''}.`,
        cite(rule.pageNumber, rule.quote),
      );
    else if (authorization.status === 'general' && rule)
      step(
        'Pregunte a su aseguradora si este servicio requiere autorización previa.',
        cite(rule.pageNumber, rule.quote),
      );
    if (situation.stage === 'authorization') {
      step(
        'Espere la autorización antes de recibir el servicio. El documento no detalla el procedimiento ni el tiempo de respuesta: consúltelos con su aseguradora.',
      );
    } else {
      if (carnet)
        step(
          'Si elige un proveedor de la Red Preferente, presente su carnet de identificación en cada servicio.',
          cite(carnet.pageNumber, carnet.quote),
        );
      if (claimDocs.length)
        step(
          `Si elige un proveedor fuera de la red, pague el servicio y conserve los documentos del reclamo: ${claimDocs.map((item) => item.title.toLowerCase()).join('; ')}.`,
          claimDocs[0],
        );
      if (claimDays)
        step(
          `Después del servicio, presente el reclamo dentro de ${claimDays} días naturales posteriores a la fecha del servicio.`,
          claimQuote,
        );
    }
  }
  steps.forEach((item, index) => {
    item.order = index + 1;
  });
  if (steps.length === 0) abstentions.push('El documento no permite armar pasos concretos para este servicio.');

  return {
    policy: {
      insurer: overview.documentData?.insurer?.value ?? null,
      policyNumber: overview.documentData?.policyNumber?.value ?? null,
      validity: overview.documentData?.validity?.value ?? null,
      demo: costParams.demo,
    },
    situation: {
      service: name,
      serviceSource: chosen?.source ?? 'custom',
      stage: situation.stage,
      date,
      text: situation.text ?? null,
    },
    coverage,
    restrictions,
    authorization,
    documents: documentsSection,
    payments,
    steps,
    deadlines: deadlines.filter((item) => item.page),
    abstentions: [...new Set(abstentions)],
    disclaimer:
      'Orientación basada en su documento. No aprueba ni garantiza cobertura; la decisión corresponde a la aseguradora.',
  };
}

module.exports = { buildPreanalysis, listServices, minusBusinessDays, addDays };
