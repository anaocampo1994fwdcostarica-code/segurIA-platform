const env = require('../../config/env');
const { capturePasswordReset, captureVerification } = require('./manual-capture.service');
const { withEmailEmissionLock } = require('./manual-emission-lock');
const integrations = require('../platform-administration/integration-log.service');
// ADR 0025: los correos son SOLO TEXTO. Con HTML, Resend reescribió el enlace (token incluido)
// y añadió un píxel de apertura; con texto plano no se observó ninguna de las dos cosas.
function verificationMessage({ token }) {
  const url = `${env.APP_PUBLIC_URL}/verificar-correo#token=${token}`;
  const hours = Math.round(env.EMAIL_VERIFICATION_TTL_MINUTES / 60);
  return {
    subject: 'Verifique su correo electrónico | SegurIA',
    text: `SegurIA\n\nPara completar el registro, confirme su correo electrónico: ${url}\n\nEste enlace vence en ${hours} horas. Si usted no solicitó el registro, puede ignorar este mensaje.\n\nEquipo SegurIA`,
  };
}
function passwordResetMessage({ token }) {
  // El token va en el fragmento (#), que el navegador no envía al servidor ni a terceros.
  const url = `${env.APP_PUBLIC_URL}/restablecer-contrasena#token=${token}`;
  return {
    subject: 'Restablezca su contraseña | SegurIA',
    text: `SegurIA\n\nRecibimos una solicitud para restablecer la contraseña de su cuenta: ${url}\n\nEste enlace vence en 30 minutos y solo puede usarse una vez. Al cambiar la contraseña se cerrarán todas sus sesiones. Si usted no lo solicitó, puede ignorar este mensaje.\n\nEquipo SegurIA`,
  };
}
function blockedAuthEmail() {
  // Visible para quien opera, sin destinatario ni token.
  // eslint-disable-next-line no-console
  console.warn('Correo de autenticación no enviado: remitente de pruebas sin aprobación (R43).');
  return { accepted: false, blocked: true, reason: 'risk-not-approved' };
}
// R43: con el remitente de pruebas no sale ningún token válido sin aceptar el riesgo residual.
function authTokensBlocked() {
  return /@resend\.dev>?\s*$/i.test(env.EMAIL_FROM ?? '') && env.EMAIL_AUTH_RESEND_DEV_APPROVED !== true;
}
// M12: textos constantes y genéricos; el detalle solo se consulta con sesión iniciada.
const NOTIFICATION_TYPES = Object.freeze({
  policy_processed: {
    title: 'Lectura de póliza finalizada',
    body: 'Una lectura de póliza terminó. Ingrese a SegurIA para revisar el resultado.',
  },
  claim_deadline: {
    title: 'Fecha de seguimiento próxima',
    body: 'Recordatorio personal: se acerca la fecha de seguimiento que usted registró en un trámite. Ingrese a SegurIA para revisarla.',
  },
  policy_renewal: {
    title: 'Fecha de vencimiento registrada próxima',
    body: 'Una de sus pólizas tiene una fecha de vencimiento registrada próxima. Ingrese a SegurIA para revisarla.',
  },
});
// Recordatorios solo dentro de la aplicación (tipo claim_deadline, sin correo): describen lo que el
// propio titular registró; nunca se presentan como mensajes de la aseguradora.
const CLAIM_REMINDERS = Object.freeze({
  documents: {
    key: 'claim-docs',
    title: 'Documentación pendiente en un trámite',
    body: 'Recordatorio personal: un trámite en preparación tiene requisitos que usted no ha marcado como reunidos. Ingrese a SegurIA para revisarlos.',
  },
  information: {
    key: 'claim-info',
    title: 'Información adicional registrada en un trámite',
    body: 'Recordatorio personal: usted registró que un trámite requiere información adicional. Ingrese a SegurIA para revisarlo.',
  },
  payment: {
    key: 'claim-pay',
    title: 'Pago por confirmar en un trámite',
    body: 'Recordatorio personal: según lo que usted registró, un trámite aprobado tiene un saldo sin pago registrado. Ingrese a SegurIA para revisarlo.',
  },
});
function notificationMessage(type) {
  const { title, body } = NOTIFICATION_TYPES[type];
  return {
    subject: `${title} | SegurIA`,
    text: `SegurIA\n\n${body}\n\n${env.APP_PUBLIC_URL}/iniciar-sesion\n\nEquipo SegurIA`,
  };
}
const normalize = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : '');
/** Indica si un correo transaccional a esta dirección podría salir con la configuración actual. */
function canEmail(to) {
  if (env.EMAIL_PROVIDER === 'simulated') return true;
  return env.EMAIL_PROVIDER === 'resend' && !!normalize(to) && normalize(to) === normalize(env.EMAIL_TEST_RECIPIENT);
}
const emailMode = () => (env.EMAIL_PROVIDER === 'resend' ? 'live' : env.EMAIL_PROVIDER);
function outcomeOf(result) {
  if (result.disabled) return { outcome: 'blocked', errorCode: 'provider_disabled' };
  if (result.blocked) return { outcome: 'blocked', errorCode: result.reason ?? 'recipient_not_allowed' };
  // «success» significa aceptado por el proveedor (o simulado), nunca entregado.
  return { outcome: 'success' };
}
/** RF-26: evidencia de cada correo, sin destinatario, enlace, token ni contenido. */
async function tracked(operation, send) {
  const log = (values) => integrations.record({ service: 'resend', operation, mode: emailMode(), ...values });
  let result;
  try {
    result = await send();
  } catch (error) {
    await log({ outcome: 'failure', errorCode: error.deliveryCode ?? 'provider_error' });
    throw error;
  }
  await log(outcomeOf(result));
  return result;
}
const sendTransactionalEmail = (input) => tracked('notification', () => transactionalEmail(input));
const sendPasswordResetEmail = (input) => tracked('password_reset', () => passwordResetEmail(input));
const sendVerificationEmail = (input) => tracked('verification', () => verificationEmail(input));
async function transactionalEmail({ to, type, notificationId }) {
  if (env.EMAIL_PROVIDER === 'disabled') return { accepted: false, disabled: true };
  if (env.EMAIL_PROVIDER === 'simulated') return { accepted: true, simulated: true };
  return deliver({
    to,
    message: notificationMessage(type),
    idempotencyKey: `notification/${notificationId}`,
    // Identificador aleatorio propio para correlacionar el estado de entrega.
    tags: [{ name: 'notification_id', value: notificationId }],
  });
}
async function passwordResetEmail({ to, token, expiresAt, issuedAt, userId }) {
  if (env.EMAIL_PROVIDER === 'disabled' || env.EMAIL_PROVIDER === 'simulated') {
    const capture = capturePasswordReset({ to, token, expiresAt, issuedAt });
    return {
      accepted: env.EMAIL_PROVIDER === 'simulated',
      disabled: env.EMAIL_PROVIDER === 'disabled',
      captured: capture.captured,
    };
  }
  if (authTokensBlocked()) return blockedAuthEmail();
  return deliver({
    to,
    message: passwordResetMessage({ token }),
    idempotencyKey: `reset/${userId}/${cryptoHash(token)}`,
  });
}
async function verificationEmail({ to, token, expiresAt, userId }) {
  const message = verificationMessage({ token, expiresAt });
  if (env.EMAIL_PROVIDER === 'disabled' || env.EMAIL_PROVIDER === 'simulated') {
    const capture = captureVerification({ to, token, expiresAt });
    return {
      accepted: env.EMAIL_PROVIDER === 'simulated',
      disabled: env.EMAIL_PROVIDER === 'disabled',
      captured: capture.captured,
    };
  }
  if (authTokensBlocked()) return blockedAuthEmail();
  return deliver({ to, message, idempotencyKey: `verify/${userId}/${cryptoHash(token)}` });
}
/**
 * RF-17: aviso final de baja. Texto genérico, sin nombre ni datos; el destinatario solo vive en
 * memoria (no se crea fila en notifications). Nunca lanza: la baja ya se completó.
 */
async function sendAccountDeletionNotice({ to, deletionId }) {
  const message = {
    subject: 'Su cuenta fue eliminada | SegurIA',
    text: 'SegurIA\n\nSu solicitud de eliminación de cuenta se completó. Si usted no la solicitó, comuníquese con la administración de la plataforma.\n\nEquipo SegurIA',
  };
  try {
    const result = await tracked('account_deletion', async () => {
      if (env.EMAIL_PROVIDER === 'disabled') return { accepted: false, disabled: true };
      if (env.EMAIL_PROVIDER === 'simulated') return { accepted: true, simulated: true };
      return deliver({ to, message, idempotencyKey: `account-deletion/${deletionId}` });
    });
    if (result.disabled) return 'disabled';
    if (result.simulated) return 'simulated';
    return result.accepted ? 'sent' : 'not_sent';
  } catch {
    return 'not_sent';
  }
}
// Resend solo hacia EMAIL_TEST_RECIPIENT (fase académica). Nunca se registra el enlace.
const deliveryError = (message, deliveryCode, recoverable) =>
  Object.assign(new Error(message), { deliveryCode, recoverable });
async function deliver({ to, message, idempotencyKey, tags }) {
  const allowed = normalize(env.EMAIL_TEST_RECIPIENT);
  if (!allowed || normalize(to) !== allowed) return { accepted: false, blocked: true };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.EMAIL_REQUEST_TIMEOUT_MS);
  try {
    let response;
    try {
      response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          from: env.EMAIL_FROM,
          to: [to],
          subject: message.subject,
          text: message.text,
          ...(tags && { tags }),
        }),
      });
    } catch {
      const code = controller.signal.aborted ? 'provider_timeout' : 'provider_unreachable';
      throw deliveryError('Email provider unavailable', code, true);
    }
    const { status } = response;
    if (!response.ok) {
      const recoverable = status >= 500 || [408, 409, 429].includes(status);
      throw deliveryError(`Email provider rejected request (${status})`, `provider_http_${status}`, recoverable);
    }
    // El identificador es evidencia de aceptación; su ausencia no convierte el envío en fallo.
    const body = await response.json?.().catch(() => null);
    const providerMessageId = /^[A-Za-z0-9-]{1,64}$/.test(body?.id ?? '') ? body.id : null;
    return { accepted: true, providerMessageId };
  } finally {
    clearTimeout(timeout);
  }
}
const cryptoHash = (value) => require('node:crypto').createHash('sha256').update(value).digest('hex');
module.exports = {
  CLAIM_REMINDERS,
  NOTIFICATION_TYPES,
  canEmail,
  notificationMessage,
  sendTransactionalEmail,
  passwordResetMessage,
  sendPasswordResetEmail,
  sendVerificationEmail,
  sendAccountDeletionNotice,
  verificationMessage,
  withEmailEmissionLock,
};
