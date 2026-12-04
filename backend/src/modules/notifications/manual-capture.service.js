const crypto = require('node:crypto');
const env = require('../../config/env');
const { isManualCaptureRuntimeAuthorized } = require('../../config/manual-runtime-context');
const { consumeCapturedVerification } = require('../identity-access/email-verification.service');

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const SYNTHETIC_EMAIL_PATTERN = /^[^@\s]+@example\.test$/i;
const DEFAULT_TTL_MS = 15 * 60 * 1000;
const DEFAULT_MAX_ITEMS = 10;

// Dos almacenes separados: un enlace de verificación nunca sustituye ni consume uno de
// recuperación (ni al revés). La capacidad máxima es común a ambos.
const captures = new Map();
const resetCaptures = new Map();
const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;
const consumedTokenFingerprints = new Map();
let cleanupTimer = null;

function normalizeRecipient(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function configuredRecipients() {
  return new Set(
    String(env.MANUAL_CAPTURE_RECIPIENTS ?? '')
      .split(',')
      .map(normalizeRecipient)
      .filter(Boolean),
  );
}

function isEnabled() {
  return (
    env.MANUAL_CAPTURE_ENABLED === true &&
    env.APP_ENV === 'manual' &&
    env.NODE_ENV === 'development' &&
    env.HOST === '127.0.0.1' &&
    env.PORT === 3001 &&
    env.EMAIL_PROVIDER === 'disabled' &&
    isManualCaptureRuntimeAuthorized()
  );
}

function isAuthorizedRecipient(recipient) {
  const normalized = normalizeRecipient(recipient);
  return SYNTHETIC_EMAIL_PATTERN.test(normalized) && configuredRecipients().has(normalized);
}

function ttlMs() {
  const configured = Number.isInteger(env.MANUAL_CAPTURE_TTL_MS) ? env.MANUAL_CAPTURE_TTL_MS : DEFAULT_TTL_MS;
  const tokenTtl = env.EMAIL_VERIFICATION_TTL_MINUTES * 60 * 1000;
  return Math.min(configured, tokenTtl);
}

function maxItems() {
  return Number.isInteger(env.MANUAL_CAPTURE_MAX_ITEMS) ? env.MANUAL_CAPTURE_MAX_ITEMS : DEFAULT_MAX_ITEMS;
}

function cleanExpired(now = Date.now()) {
  for (const store of [captures, resetCaptures]) {
    for (const [recipient, capture] of store) {
      if (capture.expiresAt <= now) store.delete(recipient);
    }
  }
  for (const [fingerprint, expiresAt] of consumedTokenFingerprints) {
    if (expiresAt <= now) consumedTokenFingerprints.delete(fingerprint);
  }
}

function tokenFingerprint(token) {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

function ensureCleanupTimer() {
  if (!cleanupTimer) {
    cleanupTimer = setInterval(() => cleanExpired(), Math.min(ttlMs(), 60_000));
    cleanupTimer.unref();
  }
}

function captureVerification({ to, token, expiresAt }) {
  if (!isEnabled()) return { captured: false, reason: 'disabled' };
  const recipient = normalizeRecipient(to);
  if (!isAuthorizedRecipient(recipient) || !TOKEN_PATTERN.test(token)) {
    return { captured: false, reason: 'unauthorized' };
  }

  cleanExpired();
  if (consumedTokenFingerprints.has(tokenFingerprint(token))) {
    return { captured: false, reason: 'already-consumed' };
  }
  if (!captures.has(recipient) && captures.size + resetCaptures.size >= maxItems()) {
    return { captured: false, reason: 'capacity' };
  }

  const tokenExpiresAt = new Date(expiresAt).getTime();
  const boundedExpiry = Math.min(tokenExpiresAt, Date.now() + ttlMs());
  if (!Number.isFinite(tokenExpiresAt) || !Number.isFinite(boundedExpiry) || boundedExpiry <= Date.now()) {
    return { captured: false, reason: 'expired' };
  }

  captures.delete(recipient);
  captures.set(recipient, Object.freeze({ token, expiresAt: boundedExpiry, tokenExpiresAt }));
  ensureCleanupTimer();
  return { captured: true };
}

async function consumeVerification(recipient) {
  if (!isEnabled() || !isAuthorizedRecipient(recipient)) return null;
  const normalized = normalizeRecipient(recipient);
  const capture = captures.get(normalized);
  if (!capture) return null;
  if (capture.expiresAt <= Date.now()) {
    captures.delete(normalized);
    return null;
  }
  const consumed = await consumeCapturedVerification(normalized, capture.token);
  if (!consumed) {
    captures.delete(normalized);
    return null;
  }
  if (captures.get(normalized) !== capture) return null;
  captures.delete(normalized);
  consumedTokenFingerprints.set(tokenFingerprint(capture.token), capture.tokenExpiresAt);
  return { verificationUrl: `${env.APP_PUBLIC_URL}/verificar-correo#token=${encodeURIComponent(capture.token)}` };
}

// Captura de recuperación de contraseña: mismas barreras que la verificación. Una captura
// solo reemplaza a otra del mismo destinatario si fue emitida DESPUÉS (issuedAt), de modo
// que una notificación retrasada no reintroduce un enlace ya invalidado.
function capturePasswordReset({ to, token, expiresAt, issuedAt }) {
  if (!isEnabled()) return { captured: false, reason: 'disabled' };
  const recipient = normalizeRecipient(to);
  if (!isAuthorizedRecipient(recipient) || !TOKEN_PATTERN.test(token)) {
    return { captured: false, reason: 'unauthorized' };
  }
  cleanExpired();
  if (consumedTokenFingerprints.has(tokenFingerprint(token))) {
    return { captured: false, reason: 'already-consumed' };
  }
  const issued = new Date(issuedAt).getTime();
  const existing = resetCaptures.get(recipient);
  if (!Number.isFinite(issued) || (existing && existing.issuedAt >= issued)) {
    return { captured: false, reason: 'stale' };
  }
  if (!existing && captures.size + resetCaptures.size >= maxItems()) {
    return { captured: false, reason: 'capacity' };
  }
  const tokenExpiresAt = new Date(expiresAt).getTime();
  const configured = Number.isInteger(env.MANUAL_CAPTURE_TTL_MS) ? env.MANUAL_CAPTURE_TTL_MS : DEFAULT_TTL_MS;
  const boundedExpiry = Math.min(tokenExpiresAt, Date.now() + Math.min(configured, PASSWORD_RESET_TTL_MS));
  if (!Number.isFinite(tokenExpiresAt) || boundedExpiry <= Date.now()) {
    return { captured: false, reason: 'expired' };
  }
  resetCaptures.set(recipient, Object.freeze({ token, expiresAt: boundedExpiry, tokenExpiresAt, issuedAt: issued }));
  ensureCleanupTimer();
  return { captured: true };
}

async function consumePasswordReset(recipient) {
  if (!isEnabled() || !isAuthorizedRecipient(recipient)) return null;
  const normalized = normalizeRecipient(recipient);
  const capture = resetCaptures.get(normalized);
  if (!capture) return null;
  if (capture.expiresAt <= Date.now()) {
    resetCaptures.delete(normalized);
    return null;
  }
  // Carga diferida: el servicio de recuperación solo se necesita en el entorno manual.
  const { isCapturedPasswordResetUsable } = require('../identity-access/password-reset.service');
  const usable = await isCapturedPasswordResetUsable(normalized, capture.token);
  if (!usable) {
    if (resetCaptures.get(normalized) === capture) resetCaptures.delete(normalized);
    return null;
  }
  if (resetCaptures.get(normalized) !== capture) return null;
  resetCaptures.delete(normalized);
  consumedTokenFingerprints.set(tokenFingerprint(capture.token), capture.tokenExpiresAt);
  return { resetUrl: `${env.APP_PUBLIC_URL}/restablecer-contrasena#token=${encodeURIComponent(capture.token)}` };
}

function clearCaptures() {
  captures.clear();
  resetCaptures.clear();
  consumedTokenFingerprints.clear();
  if (cleanupTimer) clearInterval(cleanupTimer);
  cleanupTimer = null;
}

function snapshotForTests() {
  return {
    size: captures.size + resetCaptures.size,
    recipients: [...captures.keys()],
    resetRecipients: [...resetCaptures.keys()],
  };
}

function credentialsEqual(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string') return false;
  const providedBuffer = Buffer.from(provided, 'utf8');
  const expectedBuffer = Buffer.from(expected, 'utf8');
  return providedBuffer.length === expectedBuffer.length && crypto.timingSafeEqual(providedBuffer, expectedBuffer);
}

module.exports = {
  capturePasswordReset,
  captureVerification,
  clearCaptures,
  consumePasswordReset,
  consumeVerification,
  credentialsEqual,
  isAuthorizedRecipient,
  isEnabled,
  normalizeRecipient,
  snapshotForTests,
};
