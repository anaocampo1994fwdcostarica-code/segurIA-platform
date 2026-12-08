// Controladores HTTP de sesión (tarea 1.5 bloque B). Solo traducen HTTP ↔ servicios:
// la lógica de negocio vive en auth.service.js y password-reset.service.js.
const AppError = require('../../shared/errors/AppError');
const notifications = require('../notifications/notifications.service');
const { unauthenticated } = require('./access-token.service');
const accountDeletion = require('./account-deletion.service');
const cookies = require('./auth-cookies');
const auth = require('./auth.service');
const passwordReset = require('./password-reset.service');
const schema = require('./auth.schema');

const csrfInvalid = () => new AppError(403, 'CSRF_INVALID', 'Token CSRF inválido o ausente');
const forgotAccepted = {
  message: 'Si la cuenta puede recuperarse, recibirá un correo con instrucciones.',
};

function noStore(res) {
  res.set('Cache-Control', 'no-store');
  res.set('Pragma', 'no-cache');
}

// Cuerpo común de login y refresh. El refresh token NUNCA viaja en el JSON.
function sendSession(req, res, result, { now, newSession }) {
  cookies.setRefreshCookie(res, result.refreshToken, result.session.absoluteExpiresAt, now);
  const csrfToken = cookies.issueCsrfToken(req, res, {
    sessionId: result.session.id,
    absoluteExpiresAt: result.session.absoluteExpiresAt,
    now,
    overwrite: newSession,
  });
  return res.status(200).json({
    accessToken: result.accessToken,
    expiresIn: result.expiresIn,
    csrfToken,
    user: result.user,
  });
}

async function login(req, res, next) {
  noStore(res);
  try {
    const now = new Date();
    const result = await auth.login(schema.parseLogin(req.body), now);
    return sendSession(req, res, result, { now, newSession: true });
  } catch (error) {
    return next(error);
  }
}

// Refresh: cookie → sesión (sin bloqueo) → CSRF vinculado a esa sesión → rotación.
async function refresh(req, res, next) {
  noStore(res);
  try {
    const now = new Date();
    const refreshToken = cookies.readRefreshToken(req);
    const found = await auth.findCookieSession(refreshToken);
    if (!found) {
      cookies.clearAuthCookies(res);
      throw unauthenticated('refresh-cookie');
    }
    if (!cookies.isValidCsrf(req, found.session.id)) throw csrfInvalid();
    try {
      const result = await auth.rotateRefreshToken(
        { refreshToken, sessionId: found.session.id, userId: found.session.userId },
        now,
      );
      return sendSession(req, res, result, { now, newSession: false });
    } catch (error) {
      if (error?.status === 401) cookies.clearAuthCookies(res);
      throw error;
    }
  } catch (error) {
    return next(error);
  }
}

// GET /csrf: recupera el token tras recargar la página. No renueva ni registra actividad.
async function csrf(req, res, next) {
  noStore(res);
  try {
    const now = new Date();
    const session = await auth.resolveCsrfSession(cookies.readRefreshToken(req), now);
    const csrfToken = cookies.issueCsrfToken(req, res, {
      sessionId: session.id,
      absoluteExpiresAt: session.absoluteExpiresAt,
      now,
    });
    return res.status(200).json({ csrfToken });
  } catch (error) {
    return next(error);
  }
}

// Logout idempotente:
// - sin cookie, cookie inválida o sesión ya revocada/expirada → 204 y borra cookies;
// - sesión activa con CSRF incorrecto → 403 y NO revoca ni borra cookies;
// - sesión activa con CSRF correcto → revoca (logout) y 204;
// - PostgreSQL no disponible → 503 (nunca un éxito falso).
async function logout(req, res, next) {
  noStore(res);
  try {
    const now = new Date();
    const found = await auth.findCookieSession(cookies.readRefreshToken(req));
    // Una sesión ya revocada o expirada se trata como cerrada: no exige CSRF.
    if (found && auth.isSessionActive(found.session, now)) {
      if (!cookies.isValidCsrf(req, found.session.id)) throw csrfInvalid();
      await auth.revokeSession(found.session.id, now, found.session.userId);
    }
    cookies.clearAuthCookies(res);
    return res.status(204).end();
  } catch (error) {
    return next(error);
  }
}

// RF-17: exige la cookie de la MISMA sesión y su token CSRF además del Bearer. La cuenta a
// eliminar sale siempre de la sesión: el cuerpo no admite identificadores.
async function deleteAccount(req, res, next) {
  noStore(res);
  try {
    const found = await auth.findCookieSession(cookies.readRefreshToken(req));
    if (!found || found.session.id !== req.auth.sessionId || !cookies.isValidCsrf(req, found.session.id)) {
      throw csrfInvalid();
    }
    const { password } = schema.parseAccountDeletion(req.body);
    const result = await accountDeletion.deleteOwnAccount({ userId: req.auth.userId, password });
    cookies.clearAuthCookies(res);
    return res.status(result.status === 'completed' ? 200 : 202).json(result);
  } catch (error) {
    return next(error);
  }
}

async function me(req, res, next) {
  noStore(res);
  try {
    return res.status(200).json({ user: await auth.getIdentity(req.auth.userId) });
  } catch (error) {
    return next(error);
  }
}

async function forgotPassword(req, res, next) {
  noStore(res);
  try {
    const { email } = schema.parseForgotPassword(req.body);
    await notifications.withEmailEmissionLock(email, async () => {
      const data = await passwordReset.requestPasswordReset(email);
      if (!data) return;
      // Envío en segundo plano: la respuesta no depende de si hubo correo. Los fallos no
      // se registran con el token ni el enlace.
      void notifications.sendPasswordResetEmail(data).catch(() => {});
    });
    return res.status(202).json(forgotAccepted);
  } catch (error) {
    return next(error);
  }
}

async function resetPassword(req, res, next) {
  noStore(res);
  try {
    return res.status(200).json(await passwordReset.resetPassword(schema.parseResetPassword(req.body)));
  } catch (error) {
    return next(error);
  }
}

module.exports = { csrf, deleteAccount, forgotPassword, login, logout, me, refresh, resetPassword };
