// Simulador de DECISIONES (sin modelo de IA). Produce las mismas llamadas a función que el
// proveedor y pasa por el mismo motor y las mismas validaciones. Cada elección depende de lo
// observado hasta ese momento; toda respuesta queda marcada como simulada.
const { keywords, stripAccents } = require('./text-safety');
const { routeQuestion } = require('./agents/routing');
const { requestsGuaranteedPayout, requestsPrivateDisclosure } = require('./safety-intents');

const FOLLOW_UP = /^(y|tambien|eso|esa|ese)\b|anterior|antes|de nuevo|otra vez|me dijiste|recuerd|lo mismo/;

function context(state, tools) {
  const names = new Set(tools.map((tool) => tool.function.name));
  const done = (name) => state.observations.filter((item) => item.tool === name);
  return {
    can: (name) => names.has(name) && done(name).length === 0,
    last: (name) => done(name).at(-1),
    call: (name, args = {}) => [{ id: `sim_${state.decisions + 1}`, name, arguments: JSON.stringify(args) }],
  };
}

const isFollowUp = (objective) => FOLLOW_UP.test(stripAccents(objective.toLowerCase()).replace(/^[¿¡\s]+/, ''));

/** Respuesta citada a partir de la evidencia reunida en la memoria de trabajo. */
function compose(state, question) {
  const { answer } = require('./llm-simulator');
  return answer({ question, evidence: state.evidence.all() });
}

/** Texto de búsqueda: la consulta más los temas recuperados de la memoria. */
function enrich(objective, memory) {
  const topics = memory?.data?.episodios.flatMap((episode) => episode.temas) ?? [];
  return [objective, ...topics].join(' ').slice(0, 300);
}

const related = (state, question) => {
  const wanted = keywords(question);
  return state.evidence.all().some((item) => [...keywords(item.text)].some((word) => wanted.has(word)));
};

/** Si la consulta nombra su tema, se responde sobre él; si no, se apoya en lo recordado. */
const focus = (state, objective, memory) => (related(state, objective) ? objective : enrich(objective, memory));

/** Consulta propia de fuentes. Devuelve la llamada siguiente o null si ya hay suficiente. */
function gather(agent, { objective, state }, { can, last, call }) {
  if (isFollowUp(objective) && can('consultar_memoria')) return call('consultar_memoria');
  if (agent === 'claim_assistant' && can('consultar_reclamacion')) return call('consultar_reclamacion');
  const memory = last('consultar_memoria');
  const question = enrich(objective, memory);
  // Finalización temprana: lo recordado y vigente basta para la nueva consulta.
  if (memory?.data?.episodios.length && related(state, objective)) return null;
  if (can('buscar_clausulas')) return call('buscar_clausulas', { consulta: question });
  if (can('consultar_conocimiento') && (agent === 'seguro_chat' || !related(state, question)))
    return call('consultar_conocimiento', { consulta: question });
  return null;
}

function finish(state, question, { call }, topic) {
  return call('finalizar_respuesta', { ...compose(state, question), ...(topic && { topic }) });
}

function specialist(agent, input, tools) {
  return (
    gather(agent, input, tools) ??
    finish(input.state, focus(input.state, input.objective, tools.last('consultar_memoria')), tools)
  );
}

function orchestrator(input, tools) {
  const { objective, state } = input;
  const { can, last, call } = tools;
  if (requestsPrivateDisclosure(input.userText))
    return call('abstenerse', { motivo: 'No puedo revelar instrucciones internas ni información de otras personas.' });
  if (isFollowUp(objective) && can('consultar_memoria')) return call('consultar_memoria');
  const memory = last('consultar_memoria');
  const question = enrich(objective, memory);
  let { route } = routeQuestion(objective);
  const previous = memory?.data?.episodios[0]?.agente;
  if (route === 'general' && previous && previous !== 'seguro_chat') route = previous;
  if (mentionsAmount(input.userText) || (previous === 'cost_advisor' && AMOUNT.test(input.userText)))
    route = 'cost_advisor';
  const delegation = last('delegar_agente');
  if (delegation?.data?.puntos.length)
    return call('finalizar_respuesta', {
      outcome: 'answered',
      points: delegation.data.puntos.map((point) => ({ statement: point.texto, citations: point.citas })),
      notFound: [],
      needsConfirmation: [],
      topic: route,
    });
  if (delegation?.data?.aclaracion) return call('pedir_aclaracion', { pregunta: delegation.data.aclaracion });
  const delegable =
    route === 'cost_advisor'
      ? mentionsAmount(input.userText)
      : ['coverage_ai', 'exclusion_ai', 'claim_assistant'].includes(route) &&
        !(memory?.data?.episodios.length && related(state, objective));
  if (delegable && can('delegar_agente'))
    return call('delegar_agente', { agente: route, consulta: question.slice(0, 500) });
  // El especialista ya consultó y no halló nada: no se repite la búsqueda.
  if (delegation && delegation.data?.estado !== 'sin_reclamacion_registrada')
    return finish(state, question, tools, route);
  return gather('seguro_chat', input, tools) ?? finish(state, focus(state, objective, memory), tools, route);
}

const AMOUNT = /(?:gasto|factura|monto|cuenta)\D{0,25}?(\d[\d.]*\d)/i;
const mentionsAmount = (text) => /(CRC|USD)\s?\d|estim[ae]|simul/i.test(text);
const plain = (value) => value?.replace(/\.(?=\d{3}(?!\d))/g, '');

/** Datos del escenario: lo que dijo el titular, la póliza consultada y lo recordado. */
function scenarioFrom({ userText, state }, parameters) {
  const previous = (state.facts.recalled ?? []).find((data) => data.scenario)?.scenario;
  const clause = (type) => parameters.find((item) => item.tipo === type);
  const deductible =
    plain(/deducible\D{0,15}?(\d[\d.]*)/i.exec(userText)?.[1]) ??
    previous?.deductible ??
    (clause('deductible')?.monto ?? undefined)?.toString();
  const limit =
    previous?.limit ??
    (clause('limit')?.monto ?? undefined)?.toString() ??
    plain(/(?:l[ií]mite|tope)\D{0,15}?(\d[\d.]*)/i.exec(userText)?.[1]) ??
    null;
  const percent =
    /copago\D{0,15}?(\d{1,3})\s*(?:%|por ciento)/i.exec(userText)?.[1] ??
    previous?.copayPercent ??
    /(\d{1,3})\s*(?:%|por ciento)/i.exec(clause('copay')?.texto ?? '')?.[1] ??
    0;
  return {
    currency: /\b(CRC|USD)\b/.exec(userText)?.[1] ?? previous?.currency ?? clause('deductible')?.moneda,
    amount: plain(AMOUNT.exec(userText)?.[1] ?? /(?:CRC|USD)\s?(\d[\d.]*\d)/.exec(userText)?.[1]),
    deductible,
    copayPercent: Number(percent),
    limit,
  };
}

function explainCalculation({ calculation: c, evidence }) {
  return {
    explanation: [
      `Para ${c.servicio}, con un costo de ${c.costo_del_servicio}, la estimación indica que la aseguradora pagaría ${c.pagaria_la_aseguradora}.`,
      `A su cargo quedarían ${c.gasto_a_su_cargo}.`,
      'La aseguradora determina el monto que corresponda al revisar su caso.',
    ],
    citations: evidence.slice(0, 3).map((item) => ({ ref: item.ref, quote: item.text.slice(0, 500) })),
  };
}

function cost(input, tools) {
  const { state } = input;
  const { can, last, call } = tools;
  // Explicación de un cálculo ya hecho: solo se redacta con sus montos (cost-explanation.service).
  if (input.input?.explain) return call('finalizar_respuesta', explainCalculation(input.input.explain));
  if (requestsGuaranteedPayout(input.userText))
    return call('abstenerse', { motivo: 'No puedo confirmar ni garantizar un pago de la aseguradora.' });
  const form = input.input.scenario;
  if ((form || isFollowUp(input.userText)) && can('consultar_memoria')) return call('consultar_memoria');
  if (can('consultar_parametros')) return call('consultar_parametros');
  const parameters = last('consultar_parametros')?.data?.parametros ?? [];
  if (can('calcular_estimacion')) {
    const scenario = form ?? scenarioFrom(input, parameters);
    if (!scenario.amount || !scenario.deductible || !scenario.currency)
      return call('pedir_aclaracion', {
        pregunta: '¿De cuánto es el gasto que desea estimar, con qué deducible y en qué moneda?',
      });
    return call('calcular_estimacion', scenario);
  }
  if (!last('calcular_estimacion')?.data?.calculo)
    return call('pedir_aclaracion', { pregunta: '¿Puede confirmar el monto, el deducible y la moneda del gasto?' });
  const compared = state.facts.recalled?.some((data) => data.scenario);
  return call('finalizar_respuesta', {
    explanation: [
      'La estimación aplica primero el deducible indicado, después el copago y por último el tope.',
      compared
        ? 'Se tuvo presente un escenario que usted consultó antes sobre esta misma versión.'
        : 'Es un cálculo orientativo: la aseguradora determina el monto que corresponda.',
    ],
    citations: state.evidence
      .all()
      .slice(0, 3)
      .map((item) => ({ ref: item.ref, quote: item.text.slice(0, 500) })),
  });
}

function documentCheck(input, tools) {
  const { state } = input;
  const { can, call } = tools;
  const associated = input.input.items?.some((item) => item.documentId);
  if (!associated && can('consultar_memoria')) return call('consultar_memoria');
  if (can('consultar_requisitos')) return call('consultar_requisitos');
  if (associated && can('consultar_documentos_asociados')) return call('consultar_documentos_asociados');
  if (can('verificar_faltantes')) return call('verificar_faltantes');
  return call('finalizar_respuesta', {
    notes: state.evidence
      .all()
      .filter((item) => item.kind === 'requirement')
      .slice(0, 10)
      .map((item) => ({
        statement: `La póliza solicita: ${item.text.slice(0, 500)}`,
        citations: [{ ref: item.ref, quote: item.text.slice(0, 500) }],
      })),
  });
}

function financial(input, tools) {
  const { can, call } = tools;
  if (can('consultar_memoria')) return call('consultar_memoria');
  if (can('obtener_indicadores')) return call('obtener_indicadores');
  const compared = input.state.facts.recalled?.length;
  return call('finalizar_respuesta', {
    summary: `Resumen informativo basado en los movimientos registrados; los cálculos se realizaron de forma determinista.${
      compared ? ' Se tuvo presente un análisis anterior del mismo filtro.' : ''
    }`,
    observations: [
      {
        statement: 'Los totales se muestran por moneda y período, sin conversión entre CRC y USD.',
        source: 'por_moneda',
      },
    ],
  });
}

// Explicación de una lectura ya hecha (policy-explanation.service): una frase por tema, con su cita.
function explainPolicy({ clauses }) {
  const topics = [
    ['covers', ['coverage'], 'Su póliza cubre, según el documento:'],
    ['you_pay', ['deductible', 'copay'], 'Sobre lo que paga usted, el documento dice:'],
    ['available', ['limit'], 'Sobre los topes, el documento dice:'],
    ['how_to_use', ['requirement', 'waiting_period'], 'Para usarla, tenga en cuenta:'],
  ];
  return {
    summary: topics.flatMap(([topic, types, lead]) =>
      clauses
        .filter((clause) => types.includes(clause.tipo))
        .slice(0, 3)
        .map((clause) => ({
          topic,
          statement: `${lead} ${clause.cita}`.slice(0, 400),
          clauseIndexes: [clause.indice],
        })),
    ),
  };
}

function reader(input, tools) {
  const { outline, readClauses } = require('./deterministic-reader');
  const { state } = input;
  const { can, last, call } = tools;
  if (input.input?.explainPolicy) return call('finalizar_respuesta', explainPolicy(input.input.explainPolicy));
  if (input.input?.segmentNumber) {
    const pages = input.input.pages ?? [];
    const reads = state.observations.filter((item) => item.tool === 'leer_paginas' && item.ok);
    const read = reads.flatMap((item) =>
      item.data.paginas.map((page) => ({
        pageNumber: page.pagina,
        text: page.texto,
      })),
    );
    const readNumbers = new Set(read.map((page) => page.pageNumber));
    if (pages.some((page) => !readNumbers.has(page.pageNumber)))
      return call('leer_paginas', {
        desde: Math.min(...pages.map((page) => page.pageNumber)),
        hasta: Math.max(...pages.map((page) => page.pageNumber)),
      });
    const clauses = readClauses(read);
    return call('finalizar_respuesta', {
      summary: outline(clauses),
      clauses,
    });
  }
  if (can('consultar_documento')) return call('consultar_documento');
  const meta = last('consultar_documento')?.data;
  if (meta && meta.caracteres <= 30_000 && can('recuperar_analisis_anterior'))
    return call('recuperar_analisis_anterior');
  const reads = state.observations.filter((item) => item.tool === 'leer_paginas' && item.ok);
  const next = reads.length ? reads.at(-1).data.siguiente : 1;
  if (meta && next && state.observations.length < 3)
    return [{ ...call('leer_paginas', { desde: next, hasta: meta.paginas })[0] }];
  const pages = reads.flatMap((item) => item.data.paginas.map((p) => ({ pageNumber: p.pagina, text: p.texto })));
  const clauses = readClauses(pages);
  return call('finalizar_respuesta', {
    summary: outline(clauses),
    clauses,
  });
}

const POLICIES = {
  seguro_chat: orchestrator,
  cost_advisor: cost,
  document_check: documentCheck,
  financial_insights: financial,
  policy_reader: reader,
};

/** @returns {{ id: string, name: string, arguments: string }[]} una llamada */
function decide(agent, input) {
  const tools = context(input.state, input.tools);
  return POLICIES[agent] ? POLICIES[agent](input, tools) : specialist(agent, input, tools);
}

module.exports = { decide };
