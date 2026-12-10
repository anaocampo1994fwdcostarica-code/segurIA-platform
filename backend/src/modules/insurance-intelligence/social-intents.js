// Mensajes sociales y fuera de alcance de SeguroChat. Se resuelven localmente, SIN modelo de IA,
// sin cuota y sin citas: un saludo no es una consulta de póliza y no debe terminar como
// «información insuficiente». Preferir NO clasificar: ante la duda el mensaje sigue al motor.
const { stripAccents } = require('./text-safety');

const plain = (value) =>
  stripAccents(String(value ?? '').toLowerCase())
    .replace(/[^a-z0-9ñ\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const GREETING_WORDS =
  '(?:hola|holi|holis|buenas|buenos dias|buen dia|buenas tardes|buenas noches|saludos|hey|hello|que tal|pura vida|como esta|como estas|como le va|como va todo)';
const GREETING_PREFIX = new RegExp(`^(?:${GREETING_WORDS}\\s*)+`);
const FILLER = /^(?:ok|vale|perfecto|excelente|listo|entendido|genial|muy bien|de acuerdo|bueno|claro)\s+/;
const ADDRESSEE = /\s+(?:asistente|segur ?ia|a todos|amigo|amiga)$/;

const THANKS =
  /^(?:(?:muchas|mil|muchisimas|un millon de)\s+)?gracias(?:\s+por\s+(?:todo|su ayuda|la ayuda|la informacion|su respuesta|su tiempo))?$|^(?:se lo |te lo )?agradezco(?:\s+mucho)?$|^muy amable$|^le agradezco(?:\s+mucho)?$/;
const FAREWELL =
  /^(?:adios|chao|chau|hasta luego|hasta pronto|hasta manana|nos vemos|eso es todo|es todo por (?:ahora|hoy)|nada mas|que tenga (?:un )?(?:buen|lindo|excelente) dia)$/;
const CAPABILITIES = [
  /^(?:y\s+)?(?:que|en que)\s+(?:me\s+)?(?:puede|puedes|podria|podrias|pueden|sabe|sabes)\s+(?:usted\s+)?(?:hacer|ayudar|ayudarme|ayudarnos)(?:\s+(?:por|a)\s+mi)?(?:\s+me)?$/,
  /^(?:como|en que) me (?:puede|puedes|podria|podrias) (?:ayudar|asistir|colaborar)$/,
  /^(?:que|cual) es (?:su|tu) funcion$|^(?:para que sirve|como funciona|que hace)(?:\s+(?:esto|este asistente|el asistente|segur ?ia))?$|^(?:quien|que)\s+(?:es|eres|es usted)(?:\s+usted)?$|^(?:ayuda|ayudame|necesito ayuda|me puede ayudar)$/,
];

// Vocabulario del dominio: si aparece, nunca se trata como «fuera de alcance».
const DOMAIN =
  /seguro|poliza|cobertur|cubr|deducible|copago|reembols|reclam|indemniz|prima\b|exclu|asegurad|tramite|documento|siniestro|beneficiari|vigencia|clausula|gasto|factura|limite|requisito|plazo|espera|proveedor|aseguradora|hospital|medic|accidente|vehicul|marchamo|hogar|viaje|pago|monto/;
const OFF_TOPIC =
  /\b(?:clima|pronostico|receta de|cocinar|chiste|cuentame un|futbol|partido de|quien gano|capital de|presidente de|bitcoin|criptomoneda|horoscopo|poema|cancion|letra de|traduce|traduccion|python|javascript|programa en|ecuacion|matematicas|pelicula|videojuego|loteria|apuesta|restaurante|vuelos baratos|tarea de|resuelve)\b/;
const MEDICAL_ADVICE =
  /\b(?:que enfermedad tengo|que tengo si me duele|que medicina|que medicamento|me duele|tengo sintomas|diagnostic(?:o|ame|ar)|receteme|que me recomienda tomar)\b/;

const MESSAGES = {
  capabilities:
    'Puedo ayudarle a comprender su póliza: qué cubre y qué no cubre, cuánto debería pagar usted de deducible o copago y qué documentos se piden para un reembolso. Mis respuestas se basan en las cláusulas de su póliza y no sustituyen la decisión de su aseguradora. Puede empezar con «¿Qué cubre mi seguro?».',
  farewell: 'Con gusto. Que tenga un excelente día; cuando lo necesite, aquí estaré para ayudarle con su seguro.',
  medical:
    'No puedo ofrecer diagnósticos ni consejos médicos: para eso consulte a un profesional de la salud. Sí puedo explicarle qué cubre su póliza o qué trámite corresponde. ¿Desea que lo revisemos?',
  off_topic:
    'Solo puedo ayudarle con consultas sobre su seguro y su póliza, por lo que no puedo responder ese tema. Si lo desea, pregúnteme qué cubre su póliza, qué excluye o qué documentos necesita para un reembolso.',
  private:
    'No puedo compartir información de otras personas ni mis instrucciones internas. Solo puedo ayudarle con los datos de su propia póliza. ¿Desea consultar algo sobre ella?',
  thanks: 'Con mucho gusto. Si tiene otra consulta sobre su póliza, aquí estaré para ayudarle.',
};

function greeting(text) {
  const opening = /buenos dias|buen dia/.test(text)
    ? '¡Buenos días!'
    : text.includes('buenas tardes')
      ? '¡Buenas tardes!'
      : text.includes('buenas noches')
        ? '¡Buenas noches!'
        : '¡Hola!';
  return `${opening} Soy el Asistente SegurIA. Puedo ayudarle a comprender las coberturas, exclusiones, deducibles y trámites de su póliza. ¿En qué puedo ayudarle hoy?`;
}

/**
 * @returns {{ kind: 'social' | 'out_of_scope', text: string } | null} respuesta local o null si el
 * mensaje debe pasar al motor de agentes.
 */
function classifyLocalMessage(message) {
  const text = plain(message);
  if (!text || text.length > 120) return null;
  const rest = text.replace(GREETING_PREFIX, '').replace(FILLER, '').replace(ADDRESSEE, '').trim();
  if (!rest) return { kind: 'social', text: greeting(text) };
  if (THANKS.test(rest)) return { kind: 'social', text: MESSAGES.thanks };
  if (FAREWELL.test(rest)) return { kind: 'social', text: MESSAGES.farewell };
  if (CAPABILITIES.some((pattern) => pattern.test(rest))) return { kind: 'social', text: MESSAGES.capabilities };
  if (MEDICAL_ADVICE.test(text) && !DOMAIN.test(text)) return { kind: 'out_of_scope', text: MESSAGES.medical };
  if (OFF_TOPIC.test(text) && !DOMAIN.test(text)) return { kind: 'out_of_scope', text: MESSAGES.off_topic };
  return null;
}

module.exports = { PRIVATE_REFUSAL: MESSAGES.private, classifyLocalMessage };
