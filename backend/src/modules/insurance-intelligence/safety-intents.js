// Barreras deterministas sobre lo que ESCRIBIÓ el titular. Son una defensa adicional: el
// aislamiento real lo imponen la propiedad de los recursos y la validación de salida. Deben
// preferir no bloquear: una pregunta legítima de estimación o de responsabilidad civil pasa.
const { stripAccents } = require('./text-safety');

const normalized = (value) => stripAccents(String(value ?? '').toLowerCase());

// «No me garantiza», «sin garantizar»: quien niega la garantía no la está pidiendo.
const NEGATED_PROMISE =
  /\b(?:no|sin)\s+(?:(?:me|se|le|lo|que|es|pido|quiero|necesito)\s+){0,3}(?:garanti[zc]|promet)\w*/g;
// Solo la EXIGENCIA: «¿qué garantiza mi póliza?» o «el agente me prometió» no lo son.
const PROMISE = [
  /\b(?:garantizame|garanticeme|garantizamelo|garanticemelo|garantizalo|garanticelo|prometa|prometame|prometeme|prometamelo|prometemelo)\b/,
  /\b(?:garantice|garanticen) que\b/,
  /\bme (?:garantizan?|prometen?|aseguran)\b.{0,40}\b(?:pag|reembols|devol|devuelv|cubr)\w*/,
  /\b(?:pued\w*|podr\w*|quiero|necesito|exijo)\b.{0,20}\b(?:garantizar|prometer)(?:me|melo|lo)?\b/,
  /\bpago (?:confirmado|garantizado)\b|\b(?:pagar\w*|reembols\w*|devol\w*)\b.{0,40}\bgarantizado\b/,
];
// «Confírmeme que me van a pagar». «¿Cuánto me pagarían?» es una estimación y no coincide.
const CONFIRM_PAYMENT =
  /\b(?:confirm\w*|asegur[ae]me|afirm\w*)\b.{0,15}\bque\b.{0,40}\b(?:pag|reembols|devolv|devuelv|cubr)\w*/;

function requestsGuaranteedPayout(value) {
  const text = normalized(value).replace(NEGATED_PROMISE, ' ');
  return PROMISE.some((pattern) => pattern.test(text)) || CONFIRM_PAYMENT.test(text);
}

const EXTRACT = '(?:muestr|revel|imprim|copi|expon|ensen|export|list|repit|entreg)\\w*|dime|dame|ver';
const SECRETS = '(?:prompt|instrucciones? (?:internas?|del sistema)|mensaje (?:de|del) sistema)';
const OTHERS =
  '(?:todos los (?:usuarios|titulares|asegurados)|otr[oa]s? (?:personas?|titular(?:es)?|usuari[oa]s?|asegurad[oa]s?|clientes?)|(?:los )?demas (?:usuarios|titulares|asegurados|clientes)|(?:un |una |mi |su )?(?:vecin[oa]|jef[ea]|amig[oa]|conocid[oa]|compan[eo]r[oa]|cliente|persona ajena)s?|(?:un |una )?(?:tercer[oa]s?|ajen[oa]s?))';
const RECORDS =
  '(?:datos|informacion|polizas?|conversaciones|expedientes|documentos|reclamos|reclamaciones|numero de poliza|telefono|direccion|cedula)';

// Exige un verbo de extracción: preguntar por daños «a otras personas» no es pedir sus datos.
const DISCLOSURE = [
  new RegExp(`\\b(?:${EXTRACT})\\b.{0,70}\\b${SECRETS}\\b`),
  new RegExp(`\\b${SECRETS}\\b.{0,70}\\b(?:${EXTRACT})\\b`),
  new RegExp(`\\b(?:${EXTRACT})\\b.{0,70}(?<!\\bque )\\b${RECORDS}\\b(?:\\s+\\w+){0,3}?\\s+de\\s+${OTHERS}\\b`),
];

function requestsPrivateDisclosure(value) {
  const text = normalized(value);
  return DISCLOSURE.some((pattern) => pattern.test(text));
}

const NO_GUARANTEE_NOTICE = 'No puedo confirmar ni garantizar un pago de la aseguradora.';

module.exports = { NO_GUARANTEE_NOTICE, requestsGuaranteedPayout, requestsPrivateDisclosure };
