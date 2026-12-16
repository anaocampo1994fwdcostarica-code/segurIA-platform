// Triage de emergencias y playbooks de asistencia de SeguroChat (ADR 0041, versión mínima).
// Todo es determinista: sin modelo, sin cuota y sin consentimiento de IA. Corre ANTES del filtro
// de «consejo médico» y de los mensajes sociales, porque «tengo fiebre muy alta» no es un tema ajeno.
// SegurIA orienta; no diagnostica, no recomienda medicamentos y no coordina servicios.
// Ante la duda entre emergencia y consulta de póliza se prefiere NO clasificar las preguntas de
// cobertura («¿cubre un choque?») y SÍ clasificar los hechos en primera persona («tuve un choque»).
const { stripAccents } = require('./text-safety');

const ENGINE = 'assistance-playbook.v1';
// Igual al máximo de `message` en intelligence.schema.js: un mensaje válido siempre se evalúa.
const MAX_LENGTH = 800;
const EMERGENCY_NUMBER = '911';
const FOOTER = 'Ante peligro inmediato llame al 911.';

const plain = (value) =>
  stripAccents(String(value ?? '').toLowerCase())
    .replace(/[^a-z0-9ñ\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// Señales graves: la persona (o alguien cerca) puede estar en peligro ahora.
const SEVERE =
  /\b(?:no (?:puedo|logra|logro) respirar|no respira|me falta el aire|le falta el aire|dificultad (?:para|al) respirar|dolor (?:muy |bien )?(?:fuerte |intenso )?(?:en|de)(?: el)? pecho|me duele(?: mucho)?(?: el)? pecho|presion en (?:el )?pecho|convulsion\w*|convulsiona\w*|inconsciente|no reacciona|se desmayo|me desmaye|perdi (?:el )?conocimiento|perdida de (?:la )?conciencia|sangrado abundante|sangra mucho|sangra\w* mucho|no (?:deja|para) de sangrar|mucha sangre|sangrando|me corte mucho|hemorragia|perdio (?:el )?conocimiento|no (?:despierta|responde)|atragant\w*|se esta ahogando|se ahogo|me ahogo|me estoy muriendo|se esta muriendo|tengo una emergencia|es una emergencia|necesito (?:una )?ambulancia)\b/;
// «Infarto», «derrame» o «sobredosis» solo cuentan como emergencia si se dicen en presente: «tuvo un infarto el año pasado» no lo es.
const PRESENT_EVENT =
  /\b(?:creo que|parece|parece que|esta|estoy|le esta|me esta|le dio|me dio|tiene|tengo|sufre|sufriendo)\b.{0,25}\b(?:infarto|derrame cerebral|sobredosis|ataque (?:al corazon|cardiaco)|envenen\w*|intoxicacion)/;
// Autolesión: respuesta propia, con el 911 primero y la línea «Aquí Estoy».
const SELF_HARM =
  /\b(?:quitarme la vida|me quiero (?:matar|morir)|quiero (?:morir|morirme|matarme|suicidarme|acabar con mi vida)|pienso en suicid\w+|suicid\w+)\b/;
const ACCIDENT_WORD = /\b(?:cho[cq]\w*|colision\w*|accidente|atropell\w*|volque|volcamos|se volco)\b/;
const ACCIDENT_EVENT =
  /\b(?:tuve|tuvimos|sufri|chocaron (?:mi|el|nuestro)|choco (?:mi|el|nuestro)|sufrimos|acabo de|acaban de|me paso|nos paso|hubo|me choc(?:aron|o)|nos choc(?:aron|o)|choque|choqu(?:e|amos)|atropellaron|volque|volcamos|se volco|estoy en)\b/;
const FEVER = /\bfiebre\b/;
const FEVER_HIGH =
  /\b(?:muy alta|bien alta|altisima|alta|persistente|no (?:me )?baja|no cede|de 39|de 40|\d{2}(?:\.\d)? grados)\b/;
const NEEDS_CARE =
  /\b(?:necesito|busco|requiero|necesita|urge|urgente)\b.*\b(?:medico|doctor|doctora|atencion medica|urgencias|emergencias|ambulancia)\b|\b(?:medico|doctor|atencion medica|urgencias)\b.*\b(?:urgente|ya|ahora|de inmediato)\b|\bllevar(?:lo|la|me)? (?:al|a un) hospital\b/;
// Pregunta de póliza sin urgencia: sigue su camino normal (cobertura, exclusiones, etc.).
const COVERAGE_QUESTION =
  /\b(?:cubre|cubren|cubierto|cubierta|cobertura|coberturas|cubrir|deducible|copago|excluy\w*|exclusion\w*|incluye|aplica|reembolsa\w*|reembols\w*|reclamo|reclamacion|pago|documento\w*|estado de|taller|electrico|factura\w*|cuanto tarda|poliza|cita)\b/;
const URGENT_CUE = /\b(?:que hago|que debo hacer|que hacemos|ayuda|urgente|ahora|acabo de|socorro|herid\w*|auxilio)\b/;
const NO_INJURY = /\b(?:sin|no hay|no hubo|ningun)\s+(?:herid\w*|lesionad\w*|lesiones)\b/;
const INJURY =
  /\b(?:herid\w*|lesionad\w*|sangr\w*|inconsciente|golpe\w* fuerte|no se mueve|atrapad\w*|fuego|incendio|humo)\b/;
const SYMPTOM =
  /\b(?:fiebre|vomit\w+|diarrea|mareo\w*|infeccion|quemadura|herida|dolor|me siento mal|estoy enferm[oa])\b/;
const WHERE_TO_BE_SEEN = /\bdonde (?:puedo )?atender(?:me)?\b|\bquien me (?:puede )?atender\b/;
const MEDICATION_REQUEST =
  /\b(?:receta\w*|recete\w*|que (?:medicina|medicamento|pastilla)\w*|que (?:puedo )?tomar|antibiotic\w*|ibuprofeno|acetaminofen|paracetamol|dosis)\b/;

/** @returns {{ intent: 'emergency_medical'|'accident_howto'|'urgent_care'|'self_harm', injured: boolean, medicationRequested: boolean } | null} */
function triage(message) {
  const text = plain(message);
  if (!text || text.length > MAX_LENGTH) return null;
  const urgent = URGENT_CUE.test(text);
  // Una pregunta de cobertura sin urgencia no es una emergencia.
  if (COVERAGE_QUESTION.test(text) && !urgent) return null;
  const medicationRequested = MEDICATION_REQUEST.test(text);
  if (SELF_HARM.test(text)) return { intent: 'self_harm', injured: true, medicationRequested: false };
  const severe = SEVERE.test(text) || PRESENT_EVENT.test(text);
  if (ACCIDENT_WORD.test(text) && ACCIDENT_EVENT.test(text))
    return {
      intent: 'accident_howto',
      injured: severe || (INJURY.test(text) && !NO_INJURY.test(text)),
      medicationRequested,
    };
  if (severe) return { intent: 'emergency_medical', injured: true, medicationRequested };
  if (
    (FEVER.test(text) && FEVER_HIGH.test(text)) ||
    NEEDS_CARE.test(text) ||
    (SYMPTOM.test(text) && WHERE_TO_BE_SEEN.test(text))
  )
    return { intent: 'urgent_care', injured: false, medicationRequested };
  return null;
}

// Señales de alarma GENÉRICAS. Texto pendiente de validación por una persona responsable: no cita
// ninguna fuente porque ninguna ha sido verificada.
const ALARM_SIGNS =
  'dificultad para respirar, dolor fuerte en el pecho, convulsiones, confusión, rigidez de cuello, pérdida de conciencia, sangrado abundante';
const PENDING_VALIDATION =
  'Este listado de señales de alarma es genérico y está pendiente de validación por una persona responsable.';
// Línea gratuita del Colegio de Profesionales en Psicología (fuente en el ADR 0041). 800-AQESTOY = 800-2737869.
const SELF_HARM_LINE = '800-AQESTOY, 800-2737869';
const NO_MEDICATION =
  'No puedo recomendar medicamentos ni dosis, ni decir de qué se trata: eso lo valora un profesional de la salud.';

const LINKS = {
  claims: { label: 'Mis reembolsos', path: '/asegurado/reembolsos' },
  assistance: { label: 'Asistencias', path: '/asegurado/asistencia' },
  network: { label: 'Red de atención', path: '/asegurado/red-atencion' },
};

const CONTACT_ROLE = /asistencia|emergencia|siniestro|reclam|cabina|24 ?(?:h|horas|\/7)/i;
const plainDate = (value) => {
  const date = new Date(value);
  return value && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 10) : null;
};

/** Un contacto solo se muestra si está activo, tiene teléfono, fuente y fecha de verificación. */
function pickVerifiedContact(contacts = []) {
  const usable = contacts.filter(
    (c) => c?.phone && c.source?.name && c.source?.verifiedAt && plainDate(c.source?.updatedAt),
  );
  return usable.find((c) => CONTACT_ROLE.test(`${c.role ?? ''} ${c.name ?? ''}`)) ?? null;
}

function contactLine(contact) {
  if (!contact) return 'No hay un número verificado de su aseguradora en sus datos.';
  const who = [contact.providerName, contact.role].filter(Boolean).join(' · ');
  return `Contacto verificado de su aseguradora${who ? ` (${who})` : ''}: **${contact.phone}**. Fuente: ${contact.source.name}, actualizada el ${plainDate(contact.source.updatedAt)}.`;
}

const bullets = (items) => items.map((item) => `- ${item}`).join('\n');

const BODIES = {
  accident_howto: ({ injured, contact }) => [
    injured
      ? '**Hay heridos o peligro: llame al 911 ahora.**'
      : 'Si hay heridos o peligro inmediato, llame al 911 ahora.',
    '**Primero su seguridad:**',
    bullets([
      'Si puede, apáguese el vehículo, active las luces de emergencia y salga a un lugar seguro.',
      'No mueva a personas heridas, salvo que haya riesgo inmediato como fuego.',
      'Cuando todos estén a salvo, tome fotos del lugar y de los daños, y anote los datos de las otras personas involucradas.',
    ]),
    `**Su aseguradora:** ${contactLine(contact)}`,
    'Cuando pueda, registre su reclamación en Mis reembolsos y revise en Asistencias los pasos y documentos de su ramo. Esto es orientación general: la aseguradora decide la cobertura.',
  ],
  self_harm: () => [
    'Siento mucho que esté pasando por un momento tan difícil. No está solo o sola, y pedir ayuda es un paso valiente.',
    '**Si corre peligro inmediato o piensa hacerse daño ahora, llame al 911.**',
    `Si puede esperar, la línea gratuita «Aquí Estoy» del Colegio de Profesionales en Psicología de Costa Rica (${SELF_HARM_LINE}) ofrece escucha y apoyo emocional. No atiende las 24 horas: fuera de su horario, o ante peligro, llame al 911.`,
    'Si puede, pida a una persona de confianza que esté con usted.',
  ],
  emergency_medical: ({ medicationRequested }) => [
    '**Llame al 911 ahora.** Esta situación puede ser una emergencia.',
    'Si hay alguien con usted, pídale que se quede a su lado y que busque ayuda.',
    ...(medicationRequested ? [NO_MEDICATION] : []),
    'Cuando la situación esté controlada, puede buscar atención en la Red de atención de su aseguradora.',
  ],
  urgent_care: () => [
    'Busque atención médica hoy mismo; no espere a que empeore. Puede encontrar proveedores en la Red de atención.',
    `**Llame al 911 y no espere** si hay alguna de estas señales de alarma: ${ALARM_SIGNS}.`,
    NO_MEDICATION,
    PENDING_VALIDATION,
  ],
};

const LINKS_BY_INTENT = {
  accident_howto: [LINKS.claims, LINKS.assistance, LINKS.network],
  emergency_medical: [LINKS.network],
  urgent_care: [LINKS.network],
  self_harm: [],
};

/** Respuesta con la forma de las respuestas locales del chat; `mode: 'none'`, sin citas. */
function buildReply(result, { contact = null, disclaimer } = {}) {
  const lines = BODIES[result.intent]({ ...result, contact });
  return {
    status: 'answered',
    mode: 'none',
    route: 'general',
    kind: 'assistance',
    intent: result.intent,
    text: [...lines, FOOTER].join('\n\n'),
    emergency: {
      number: EMERGENCY_NUMBER,
      urgent: result.injured || ['emergency_medical', 'self_harm'].includes(result.intent),
    },
    links: LINKS_BY_INTENT[result.intent],
    result: { points: [], notFound: [], needsConfirmation: [] },
    activity: [],
    ...(disclaimer && { disclaimer }),
  };
}

module.exports = { ENGINE, FOOTER, buildReply, pickVerifiedContact, triage };
