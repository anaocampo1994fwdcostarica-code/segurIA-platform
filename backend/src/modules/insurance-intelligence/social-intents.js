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

// Triage mínimo de emergencias, accidentes y atención urgente (ADR 0041): va ANTES de cualquier otro filtro,
// incluido el de consejo médico, y se resuelve local, sin modelo, sin cuota y sin consentimiento de IA.
// Solo situaciones agudas en primera persona o presente; las preguntas de póliza («¿cubre un infarto?») no lo
// activan. Nunca diagnostica ni indica medicamentos. Los textos de salud están pendientes de validación.
const IMMEDIATE_WORDS =
  /\b(?:ahora|ya|urgente|en este momento|ayuda|socorro|auxilio|ambulancia|no responde|no despierta)\b/;
const POLICY_QUESTION =
  /\b(?:cubre|cubren|cubierto|cubrir|cubriria|cobertura|reembols\w*|deducible|copago|coaseguro|poliza|plazo|documentos?|requisitos?|cuanto pag\w*|me cubr\w*)\b/;
const SELF_HARM =
  /\bquitarme la vida\b|\bme quiero (?:matar|morir)\b|\bquiero (?:morir|morirme|matarme|suicidarme|acabar con mi vida)\b|\bsuicid\w+/;
const ACUTE = [
  /\bme duele (?:mucho )?(?:el )?pecho\b|\bdolor\b.{0,20}\bpecho\b/,
  /\bno (?:puedo|logro|consigo) respirar\b|\bme falta el aire\b|\bdificultad (?:para|al) respirar\b|\bsin aire\b/,
  /\b(?:estoy|esta|se esta|me estoy)\s+(?:ahogando|atragantando)\b|\batragant\w+/,
  /\b(?:se |me )?desmay\w+/,
  /\bperdio el conocimiento\b|\bperdi el conocimiento\b|\binconsciente\b|\bno (?:despierta|responde|reacciona)\b/,
  /\bconvulsion\w*|\bconvulsiona\w*/,
  /\bno (?:deja|para) de sangrar\b|\bsangrando\b|\bhemorragia\b|\bmucha sangre\b|\bsangrado (?:abundante|fuerte)\b/,
  /\b(?:creo que|parece|esta|estoy|le esta|me esta|le dio|me dio|tiene|tengo|sufre)\b.{0,25}\b(?:infarto|derrame|sobredosis|ataque (?:al corazon|cardiaco)|envenen\w+|intoxic\w+)/,
  /\baccidente (?:grave|serio)\b|\bme (?:atropellaron|chocaron) y\b|\bestoy herid[oa]\b|\bhay (?:un |una )?herid[oa]s?\b/,
  /\btengo una emergencia\b|\bes una emergencia\b|\bnecesito (?:una )?ambulancia\b|\bllam\w+ al 911\b|\bayuda urgente\b|\bnecesito ayuda (?:ahora|ya|urgente)\b/,
];
// «Tuve un choque, ¿qué hago?»: un evento vial ya ocurrido y la petición de pasos a seguir.
const ACCIDENT_EVENT =
  /\b(?:tuve|tuvimos|sufri|sufrimos|me dieron|nos dieron|me dio|me pego)\b.{0,20}\b(?:choque|accidente|colision|golpe (?:con|al) (?:el )?(?:carro|vehiculo|auto))\b|\b(?:me|nos) (?:chocaron|chocaron el|golpearon)\b|\bchoque\b.{0,15}\b(?:ahora|hoy|hace un rato)\b/;
const HOWTO =
  /\bque (?:hago|debo hacer|tengo que hacer|hacer)\b|\bcomo (?:procedo|actuo)\b|\bque (?:pasos|sigue)\b|\bayuda\b|\borientacion\b/;
// «Tengo fiebre muy alta y necesito un médico»: malestar presente y búsqueda de atención.
const SYMPTOM =
  /\b(?:fiebre|calentura|vomit\w+|diarrea|mareo\w*|infeccion|quemadura|herida|me siento mal|estoy enferm[oa]|dolor)\b/;
const WANTS_DOCTOR =
  /\bnecesito (?:ver a )?(?:un |una )?(?:medic[oa]|doctor[a]?|atencion medica)\b|\bbusco (?:un |una )?(?:medic[oa]|doctor[a]?)\b|\bdonde (?:puedo )?atender(?:me)?\b|\bquien me (?:puede )?atender\b/;

const FOOTER = 'Ante peligro inmediato llame al 911.';
const ROUTES = {
  claims: { label: 'Mis reembolsos', path: '/asegurado/reembolsos' },
  assistance: { label: 'Asistencias', path: '/asegurado/asistencia' },
  network: { label: 'Red de atención', path: '/asegurado/red-atencion' },
};
const INSURER_CONTACT = '{{insurer_contact}}';
const NO_INSURER_CONTACT = 'No hay un número verificado de su aseguradora en sus datos.';

const MESSAGES = {
  emergency: `Si usted o alguien cerca está en peligro, llame ahora al 911 (Costa Rica) o acuda al servicio de emergencias más cercano. No puedo dar indicaciones clínicas y SegurIA no despacha asistencia. Cuando la situación esté controlada, avise a su aseguradora y conserve facturas y documentos; entonces puedo ayudarle a revisar su póliza. ${FOOTER}`,
  self_harm: `Siento mucho que esté pasando por un momento tan difícil. No está solo o sola, y pedir ayuda es un paso valiente. Si corre peligro inmediato o piensa hacerse daño ahora, llame al 911. Si puede esperar, la línea gratuita «Aquí Estoy» del Colegio de Profesionales en Psicología de Costa Rica (800-AQESTOY, 800-2737869) ofrece escucha y apoyo emocional; no atiende las 24 horas, así que fuera de su horario, o ante peligro, llame al 911. Si puede, pida a una persona de confianza que esté con usted. ${FOOTER}`,
  accident_howto: `Lo primero es su seguridad: si puede, póngase a salvo y señalice el lugar (luces de emergencia, triángulo o conos). Si hay personas heridas o peligro, llame al 911. ${INSURER_CONTACT} Cuando todo esté controlado, anote lo ocurrido, tome fotos y conserve los documentos. Puede registrar el trámite en Mis reembolsos, revisar Asistencias y buscar proveedores en Red de atención. No puedo decir si el evento está cubierto: lo decide su aseguradora. ${FOOTER}`,
  urgent_care: `Si se siente mal, busque atención médica cuanto antes: acuda a un centro de salud o consulte a un profesional. No puedo diagnosticar ni indicar medicamentos. Vaya a urgencias o llame al 911 si hay dificultad para respirar, dolor fuerte en el pecho, convulsiones, confusión, rigidez de cuello o pérdida de conciencia. Puede ver los proveedores de su red en Red de atención. Nota: este texto está pendiente de validación por una persona responsable. ${FOOTER}`,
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

const LINKS = {
  accident_howto: [ROUTES.claims, ROUTES.assistance, ROUTES.network],
  urgent_care: [ROUTES.network],
};

/** Sustituye el marcador del contacto por el contacto VERIFICADO de la aseguradora, o por el aviso de que no hay. */
function withInsurerContact(text, contact) {
  const line = contact
    ? `Contacto verificado de su aseguradora: ${contact.name}${contact.role ? ` (${contact.role})` : ''}, ${contact.phone ?? contact.email}.`
    : NO_INSURER_CONTACT;
  return text.replace(INSURER_CONTACT, line);
}

function triage(text) {
  if (text.length > 600) return null;
  const selfHarm = SELF_HARM.test(text);
  const acute = selfHarm || ACUTE.some((pattern) => pattern.test(text));
  const accident = !acute && ACCIDENT_EVENT.test(text) && HOWTO.test(text);
  const urgentCare = !acute && !accident && SYMPTOM.test(text) && WANTS_DOCTOR.test(text);
  if (!acute && !accident && !urgentCare) return null;
  // Una consulta de póliza sin señal de inmediatez no es una emergencia.
  if (POLICY_QUESTION.test(text) && !IMMEDIATE_WORDS.test(text)) return null;
  const kind = selfHarm ? 'self_harm' : acute ? 'emergency' : accident ? 'accident_howto' : 'urgent_care';
  return {
    kind: kind === 'self_harm' ? 'emergency' : kind,
    text: MESSAGES[kind],
    ...(LINKS[kind] && { links: LINKS[kind] }),
  };
}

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
 * @returns {{ kind: 'emergency' | 'accident_howto' | 'urgent_care' | 'social' | 'out_of_scope', text: string, links?: object[] } | null} respuesta local o null si el
 * mensaje debe pasar al motor de agentes.
 */
function classifyLocalMessage(message) {
  const text = plain(message);
  // El 911 va primero: antes del límite de longitud y de los filtros de consejo médico y tema ajeno.
  const urgent = triage(text);
  if (urgent) return urgent;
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

module.exports = { PRIVATE_REFUSAL: MESSAGES.private, classifyLocalMessage, withInsurerContact };
