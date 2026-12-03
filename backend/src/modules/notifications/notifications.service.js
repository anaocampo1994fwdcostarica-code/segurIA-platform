const env = require('../../config/env');
const { captureVerification } = require('./manual-capture.service');
const { withEmailEmissionLock } = require('./manual-emission-lock');
function escapeHtml(value) {
  return String(value).replace(
    /[&<>'"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[c],
  );
}
function verificationMessage({ token }) {
  const url = `${env.APP_PUBLIC_URL}/verificar-correo#token=${token}`;
  const hours = Math.round(env.EMAIL_VERIFICATION_TTL_MINUTES / 60);
  return {
    subject: 'Verifique su correo electrónico | SegurIA',
    html: `<div style="font-family:Arial,sans-serif;color:#123047;max-width:600px;margin:auto"><h1 style="color:#0077b6">SegurIA</h1><p>Le damos la bienvenida a SegurIA.</p><p>Para completar el registro, confirme su correo electrónico.</p><p><a href="${escapeHtml(url)}" style="background:#0077b6;color:#fff;padding:12px 20px;text-decoration:none">Verificar mi correo electrónico</a></p><p>Este enlace vence en ${hours} horas. Si usted no solicitó el registro, puede ignorar este mensaje.</p><p>Equipo SegurIA<br><em>Tu guía inteligente en seguros.</em></p></div>`,
    text: `SegurIA\n\nPara completar el registro, confirme su correo electrónico: ${url}\n\nEste enlace vence en ${hours} horas. Si usted no solicitó el registro, puede ignorar este mensaje.\n\nEquipo SegurIA`,
  };
}
async function sendVerificationEmail({ to, token, expiresAt, userId }) {
  const message = verificationMessage({ token, expiresAt });
  if (env.EMAIL_PROVIDER === 'disabled' || env.EMAIL_PROVIDER === 'simulated') {
    const capture = captureVerification({ to, token, expiresAt });
    return {
      accepted: env.EMAIL_PROVIDER === 'simulated',
      disabled: env.EMAIL_PROVIDER === 'disabled',
      captured: capture.captured,
    };
  }
  const recipient = typeof to === 'string' ? to.trim().toLowerCase() : '';
  const allowed = typeof env.EMAIL_TEST_RECIPIENT === 'string' ? env.EMAIL_TEST_RECIPIENT.trim().toLowerCase() : '';
  if (!allowed || recipient !== allowed) return { accepted: false, blocked: true };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.EMAIL_REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `verify/${userId}/${cryptoHash(token)}`,
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM,
        to: [to],
        subject: message.subject,
        html: message.html,
        text: message.text,
      }),
    });
    if (!response.ok) throw new Error(`Email provider rejected request (${response.status})`);
    return { accepted: true };
  } finally {
    clearTimeout(timeout);
  }
}
const cryptoHash = (value) => require('node:crypto').createHash('sha256').update(value).digest('hex');
module.exports = {
  escapeHtml,
  sendVerificationEmail,
  verificationMessage,
  withEmailEmissionLock,
};
