// Access tokens JWT (ADR 0010): HS256, 15 minutos, algoritmo fijo y claims mínimos.
// El rol del token es informativo para el cliente; la autorización usa siempre el rol
// leído de la base de datos en cada petición (require-auth).
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const env = require('../../config/env');
const AppError = require('../../shared/errors/AppError');

const ACCESS_TOKEN_ALGORITHM = 'HS256';
const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const ROLES = ['insured', 'insurer_manager', 'platform_admin'];
const JWT_SHAPE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const MAX_TOKEN_LENGTH = 2048;

// Se usa la clave decodificada (32 bytes o más), no el texto base64url.
const signingKey = Buffer.from(env.JWT_ACCESS_SECRET, 'base64url');

const subjectSchema = z.object({ userId: z.uuid(), sessionId: z.uuid(), role: z.enum(ROLES) }).strict();
const claimsSchema = z
  .object({
    sub: z.uuid(),
    sid: z.uuid(),
    role: z.enum(ROLES),
    jti: z.uuid(),
    iss: z.literal(env.JWT_ISSUER),
    aud: z.literal(env.JWT_AUDIENCE),
    iat: z.number().int().nonnegative(),
    exp: z.number().int().positive(),
  })
  .strict();

function unauthenticated(reason) {
  const error = new AppError(401, 'UNAUTHENTICATED', 'Autenticación requerida');
  // Motivo interno para pruebas y diagnóstico; el error-handler no lo expone al cliente.
  Object.defineProperty(error, 'reason', { value: reason, enumerable: false });
  return error;
}

function createAccessToken(subject) {
  const { userId, sessionId, role } = subjectSchema.parse(subject);
  return jwt.sign({ sid: sessionId, role }, signingKey, {
    algorithm: ACCESS_TOKEN_ALGORITHM,
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    issuer: env.JWT_ISSUER,
    audience: env.JWT_AUDIENCE,
    subject: userId,
    jwtid: crypto.randomUUID(),
  });
}

function verifyAccessToken(token) {
  if (typeof token !== 'string' || token.length > MAX_TOKEN_LENGTH || !JWT_SHAPE.test(token)) {
    throw unauthenticated('malformed');
  }
  let payload;
  try {
    payload = jwt.verify(token, signingKey, {
      algorithms: [ACCESS_TOKEN_ALGORITHM],
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
    });
  } catch (error) {
    throw unauthenticated(error?.name === 'TokenExpiredError' ? 'expired' : 'invalid');
  }
  const parsed = claimsSchema.safeParse(payload);
  if (!parsed.success) throw unauthenticated('claims');
  const claims = parsed.data;
  if (claims.exp <= claims.iat || claims.exp - claims.iat > ACCESS_TOKEN_TTL_SECONDS) throw unauthenticated('claims');
  return { userId: claims.sub, sessionId: claims.sid, role: claims.role, tokenId: claims.jti };
}

module.exports = {
  ACCESS_TOKEN_ALGORITHM,
  ACCESS_TOKEN_TTL_SECONDS,
  createAccessToken,
  verifyAccessToken,
  unauthenticated,
};
