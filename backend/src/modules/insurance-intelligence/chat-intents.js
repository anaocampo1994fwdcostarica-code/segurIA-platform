// Intención de SeguroChat para responder con datos exactos SIN modelo de IA. Función pura: solo mira
// lo que escribió el titular. Ante la duda devuelve null y el mensaje sigue por el motor de agentes.
const { requestsPrivateDisclosure } = require('./safety-intents');
const { stripAccents } = require('./text-safety');

const MAX_LENGTH = 300;

const plain = (value) =>
  stripAccents(String(value ?? '').toLowerCase())
    .replace(/\s+/g, ' ')
    .trim();

/**
 * message: cómo lo nombra la persona · benefit: nombre del beneficio en el PDF · clause: cómo aparece
 * en exclusiones, esperas y autorizaciones. El orden importa: «consultas de psicología» es salud
 * mental y «terapia física» no es una consulta.
 */
const SERVICES = [
  {
    key: 'mental',
    label: 'psicología y salud mental',
    message: /psicolog|psiquiatr|salud mental|terapia psicolog/,
    benefit: /salud mental|psicolog|psiquiatr/,
    clause: /salud mental|psicolog|psiquiatr/,
  },
  {
    key: 'physio',
    label: 'terapia física',
    message: /terapias? fisicas?|fisioterap|rehabilitacion/,
    benefit: /fisioterap|rehabilitacion|terapia fisica/,
    clause: /fisioterap|rehabilitacion|terapias? prolongadas/,
  },
  {
    key: 'specialist',
    label: 'consulta con especialista',
    message: /especialista/,
    benefit: /especialista/,
    clause: /especialista/,
  },
  {
    key: 'lab',
    label: 'exámenes de laboratorio e imágenes',
    message: /laboratorio|resonancia|\btac\b|tomografia|rayos x|ultrasonido|\bexamen(es)?\b/,
    benefit: /laboratorio|gabinete/,
    clause: /laboratorio|resonancia|tomografia|imagenes/,
  },
  {
    key: 'lenses',
    label: 'lentes',
    message: /\blentes?\b|anteojos|armazon/,
    benefit: /lentes|optic/,
    clause: /lentes|armazon/,
  },
  {
    key: 'dental',
    label: 'atención dental',
    message: /\bdental(es)?\b|dentista|odontolog|ortodoncia|\bmuelas?\b|\bdientes?\b/,
    benefit: /dental|odontolog/,
    clause: /dental|odontolog|ortodoncia/,
  },
  {
    key: 'ambulance',
    label: 'ambulancia',
    message: /ambulancia/,
    benefit: /ambulancia/,
    clause: /ambulancia/,
  },
  {
    key: 'maternity',
    label: 'maternidad',
    message: /maternidad|embaraz|\bparto\b|cesarea/,
    benefit: /maternidad/,
    clause: /maternidad|embarazo|parto|fertilidad|reproduccion/,
  },
  {
    key: 'checkup',
    label: 'chequeo preventivo',
    message: /chequeo|preventiv/,
    benefit: /chequeo|preventiv/,
    clause: /chequeo|preventiv/,
  },
  {
    key: 'vaccines',
    label: 'vacunas',
    message: /vacun/,
    benefit: /vacun/,
    clause: /vacun/,
  },
  {
    key: 'abroad',
    label: 'atención en el extranjero',
    message: /extranjero|fuera del pais|de viaje/,
    benefit: /extranjero/,
    clause: /extranjero|viajes/,
  },
  {
    key: 'medication',
    label: 'medicamentos',
    message: /medicamento|farmacia|medicinas(?! general)/,
    benefit: /medicamento/,
    clause: /medicamento/,
  },
  {
    key: 'emergency',
    label: 'emergencias',
    message: /emergencia|urgencia/,
    benefit: /emergencia|urgencia/,
    clause: /emergencia/,
  },
  {
    key: 'surgery',
    label: 'cirugía',
    message: /cirugia|operacion|operarme|quirurg/,
    benefit: /cirugia/,
    clause: /cirugia|quirurg/,
  },
  {
    key: 'hospital',
    label: 'hospitalización',
    message: /hospitaliza|internamiento|internad[oa]/,
    benefit: /hospitalizacion/,
    clause: /hospitaliza|internamiento/,
  },
  {
    key: 'consult',
    label: 'consultas médicas',
    message: /\bconsultas?\b(?! (sobre|acerca))|medicina general|medico general|cita medica/,
    benefit: /consultas? (de medicina|con especialista|medica)/,
    clause: /consulta/,
  },
];

const PATTERNS = {
  // Preguntas abiertas o de criterio: las razona el motor de agentes.
  open: /me conviene|recomiend|aconsej|\bpor que\b|en mi caso|deberia|que pasa si|vale la pena|es mejor|que opina|compara con otr/,
  memory: /me dijiste|me dijo|dijiste|hablamos|conversamos|lo anterior|recuerdas|recuerda que/,
  // Parámetros que aporta la persona («deducible 100000», «copago 20%»): los calcula el motor.
  ownParameters:
    /\d+(?:[.,]\d+)?\s*(%|por ?ciento)|\b(deducible|copago|coaseguro|tope|limite)\b(?: (?:pendiente|restante))?(?: (?:de|del|es|en|seria))*:? ?(?:₡|crc|\$)? ?\d{2,}/,
  foreignCurrency: /us\$|\busd\b|dolar/,
  finance:
    /\b(he|han|llevo|me han)\b[^?.]{0,25}\b(recibido|gastado|recuperado|reembolsado|pagado)\b|\bcuanto\b[^?.]{0,30}\b(gaste|recibi|recupere)\b|pendientes? de (recibir|cobrar|cobro|pago|reembols)|\bcuanto\b[^?.]{0,40}\b(pendiente de|por cobrar|me deben)\b|\b(mis gastos|estado de (mi|mis) (reembolsos?|tramites?)|(mis )?reembolsos? (recibidos?|pendientes?)|tramites pendientes)\b/,
  documents:
    /\bdocumentos\b|\bpapeles\b|expediente|\bdocumento\b[^?.]{0,40}\b(falta|reembols|tramite|reclamo|presentar)|\b(falta|necesito|presentar)\b[^?.]{0,20}\bdocumento\b|requisitos?[^?.]{0,30}\b(reembols|reclamo|tramite)|que (debo|tengo que|necesito) (presentar|adjuntar|entregar|enviar)/,
  claimHowTo:
    /\b(como|donde|pasos)\b[^?.]{0,40}\b(solicit\w*|pido|pedir|present\w*|tramit\w*|gestion\w*|envi\w*|reclam\w*|hago)\b[^?.]{0,60}(reembols|preautoriz|autorizacion|reclamo)|\bcomo (se )?(reclam[oa]|reembols\w*)\b|\bcomo funciona[^?.]{0,20}reembols|plazo[^?.]{0,40}(reclamo|reembols)|(cuanto|que) (tiempo|plazo)[^?.]{0,40}(reclam|reembols|respond|tarda)|cuanto (tardan|demoran)/,
  concept:
    /(?:que (?:es|significa|quiere decir)|significado de|definicion de)(?: (?:un|una|el|la|las|los))? (preexistencia|autorizacion previa|periodo de espera|carencia|suma maxima|evento)/,
  authorization: /autorizacion|preautoriz|\bautorizar\b|\bautorizan\b/,
  network:
    /\bproveedor(es)?\b|\bdonde\b[^?.]{0,40}\b(atend\w*|atiend\w*|consultar|ir)\b|\b(que|cuales)\b[^?.]{0,15}\b(hospitales|clinicas|medicos|doctores)\b|red (preferente|medica|de (proveedores|atencion|medicos|hospitales))|\bmi red\b|centros de atencion/,
  howToUse:
    /\bcomo (puedo |debo )?(uso|usar|utilizo|utilizar|funciona|empiezo a usar|aprovecho|aprovechar)\b[^?.]{0,20}\b(seguro|poliza)\b|pasos para usar/,
  coverageAsk: /que (me )?(cubre|incluye|ampara)|beneficio/,
  exclusions:
    /exclu|\bno (me )?(cubre|incluye|ampara)\b|no (esta|queda|estan) (cubiert|incluid)|restriccion|sin cobertura/,
  waiting: /(periodo|plazo|tiempo)s? de (espera|carencia)|carencia|a partir de cuando|desde cuando (puedo|tengo|me)/,
  money:
    /deducible|copago|coaseguro|\btope|suma (maxima|asegurada)|limite (maximo|anual general)|\bcuanto\b[^?.]{0,50}(pag[oua]\w*|cuesta|sale|cobran|costaria)|\bcosto\b|\bprecio\b|de mi bolsillo/,
  benefit:
    /cubr|cubiert|cobertur|incluye|ampara|beneficio|limite|sesion|consultas?\b|cuant|puedo usar|tengo|\bhay\b|aplica/,
  coverage: /cubr|cubiert|cobertur|beneficio|ampara|\bincluye\b/,
};

/** Monto escrito por la persona: «2000000», «₡ 2 000 000», «2 millones». Los años no son montos. */
function amountIn(text) {
  const words = /(\d+(?:[.,]\d+)?) ?(millones|millon|mil)\b/.exec(text);
  if (words) return Math.round(Number(words[1].replace(',', '.')) * (words[2] === 'mil' ? 1_000 : 1_000_000));
  for (const [, currency, digits] of text.matchAll(/(₡|crc )? ?(\d{1,3}(?:[ .,]\d{3})+|\d{4,12})(?!\d)/g)) {
    const value = Number(digits.replace(/[ .,]/g, ''));
    if (!currency && value >= 1900 && value <= 2100) continue;
    if (value > 0) return value;
  }
  return null;
}

const serviceIn = (text) => SERVICES.find((service) => service.message.test(text))?.key ?? null;

function networkOf(text) {
  if (/fuera de (la )?red|sin red|por reembolso/.test(text)) return 'out';
  return /(en|dentro de) (la |mi )?red/.test(text) ? 'in' : null;
}

/** Concepto económico preguntado. */
function topicOf(text, service, amount) {
  if (amount !== null) return 'cost';
  const copay = /copago/.test(text);
  const coinsurance = /coaseguro/.test(text);
  if (copay && coinsurance && /diferencia|distint|\bvs\b|\bentre\b|que es/.test(text)) return 'compare';
  if (service) return 'cost';
  const asked = [
    /deducible/.test(text) && 'deductible',
    coinsurance && !/tope/.test(text) && 'coinsurance',
    copay && 'copay',
    /\btope/.test(text) && 'cap',
    /suma (maxima|asegurada)|limite (maximo|anual)/.test(text) && 'sum',
  ].filter(Boolean);
  return asked.length === 1 ? asked[0] : 'cost';
}

/**
 * @returns {null | { intent: string, service: string|null, network: 'in'|'out'|null,
 *   amount: number|null, topic: string|null }}
 */
function detectIntent(message, previousUserMessages = []) {
  const text = plain(message);
  if (!text || String(message).length > MAX_LENGTH || requestsPrivateDisclosure(message)) return null;
  if (PATTERNS.open.test(text) || PATTERNS.memory.test(text)) return null;
  if (PATTERNS.ownParameters.test(text) || PATTERNS.foreignCurrency.test(text)) return null;

  let service = serviceIn(text);
  // «¿Y cuántas sesiones puedo usar?» continúa el servicio del mensaje anterior.
  if (!service && /sesion/.test(text) && previousUserMessages.length)
    service = serviceIn(plain(previousUserMessages.at(-1)));
  const amount = amountIn(text);
  const network = networkOf(text);
  const found = (intent, topic = null) => ({ intent, service, network, amount, topic });

  const term = PATTERNS.concept.exec(text)?.[1];
  if (term && !service) return found('concept', term === 'carencia' ? 'periodo de espera' : term);
  if (PATTERNS.finance.test(text) && !/\b(como|documentos?|requisitos?|plazo)\b/.test(text)) return found('finance');
  if (PATTERNS.documents.test(text)) return found('documents');
  if (PATTERNS.claimHowTo.test(text)) return found('claim_howto');
  if (PATTERNS.authorization.test(text)) return found('authorization');
  if (
    PATTERNS.network.test(text) &&
    amount === null &&
    !/cuanto|deducible|copago|coaseguro|\btope|cubr|como (uso|usar)/.test(text)
  )
    return found('network');
  if (PATTERNS.howToUse.test(text) && !PATTERNS.coverageAsk.test(text)) return found('how_to_use');
  if (PATTERNS.exclusions.test(text)) return found('exclusions');
  if (PATTERNS.waiting.test(text)) return found('waiting');
  if (PATTERNS.money.test(text)) return found('money', topicOf(text, service, amount));
  if (service && (PATTERNS.benefit.test(text) || text.split(' ').length <= 4)) return found('benefit');
  if (PATTERNS.coverage.test(text)) return found('coverage');
  return null;
}

module.exports = { SERVICES, amountIn, detectIntent };
