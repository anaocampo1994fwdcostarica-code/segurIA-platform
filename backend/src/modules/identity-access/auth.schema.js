// Validación estricta de las entradas de autenticación (Zod). Campos adicionales → 400:
// el cliente nunca puede enviar roles, organizaciones, estados ni privilegios.
const { z } = require('zod');
const AppError = require('../../shared/errors/AppError');
const {
  MAX_PASSWORD_BYTES,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  isCommonPassword,
} = require('./password.service');

const email = z.string().trim().email().max(320);

// Login: sin política de contraseñas (no es retroactiva); solo límites de tamaño razonables
// para no procesar entradas arbitrarias con bcrypt.
const loginSchema = z.object({ email, password: z.string().min(1).max(256) }).strict();
const forgotPasswordSchema = z.object({ email }).strict();
const resetPasswordSchema = z
  .object({
    token: z
      .string()
      .length(43)
      .regex(/^[A-Za-z0-9_-]+$/),
    password: z
      .string()
      .min(MIN_PASSWORD_LENGTH)
      .max(MAX_PASSWORD_LENGTH)
      .refine(
        (value) => Buffer.byteLength(value, 'utf8') <= MAX_PASSWORD_BYTES,
        'La contraseña supera el límite UTF-8 permitido',
      )
      .refine((value) => !isCommonPassword(value), 'La contraseña es demasiado común o repetitiva'),
  })
  .strict();

const normalizeEmail = (value) => value.trim().toLowerCase();

function parse(schema, body, message) {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new AppError(400, 'VALIDATION_ERROR', message, {
      // Mismo formato que el registro. Nunca se devuelve el valor recibido.
      fields: result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    });
  }
  return result.data;
}

const accountDeletionSchema = z.strictObject({
  password: z.string().min(1).max(256),
  confirmation: z.literal('ELIMINAR MI CUENTA'),
});

module.exports = {
  normalizeEmail,
  parseAccountDeletion: (body) => parse(accountDeletionSchema, body, 'Confirme la eliminación de la cuenta'),
  parseLogin: (body) => {
    const data = parse(loginSchema, body, 'La solicitud de inicio de sesión no es válida');
    return { ...data, email: normalizeEmail(data.email) };
  },
  parseForgotPassword: (body) => ({
    email: normalizeEmail(parse(forgotPasswordSchema, body, 'La solicitud no es válida').email),
  }),
  // Un token con formato inválido responde igual que uno inexistente.
  parseResetPassword: (body) => {
    if (body && typeof body === 'object' && 'token' in body && !/^[A-Za-z0-9_-]{43}$/.test(String(body.token))) {
      throw new AppError(400, 'INVALID_RESET_TOKEN', 'El enlace de recuperación no es válido o ya no está disponible');
    }
    return parse(resetPasswordSchema, body, 'La solicitud de restablecimiento no es válida');
  },
};
