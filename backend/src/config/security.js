const { z } = require('zod');

const schema = z.object({
  CORS_ALLOWED_ORIGINS: z
    .string()
    .default('http://127.0.0.1:5173,http://localhost:5173')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.string().url()).min(1)),
  TRUST_PROXY: z
    .enum(['false', 'true'])
    .default('false')
    .transform((value) => value === 'true'),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).max(86_400_000).default(900_000),
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(10_000).default(100),
});

const result = schema.safeParse(process.env);
if (!result.success) {
  throw new Error(`Configuración de seguridad inválida: ${result.error.message}`);
}

module.exports = Object.freeze(result.data);
