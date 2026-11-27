// Lee y valida las variables de entorno al arrancar.
// Si alguna falta o es inválida, el servidor NO inicia (doc FWD 01 §6).
const { z } = require('zod');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  // Fase local: solo direcciones de loopback. Abrir a la red será un cambio explícito.
  HOST: z.enum(['127.0.0.1', 'localhost', '::1']).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
});

const result = envSchema.safeParse(process.env);

if (!result.success) {
  // Solo se muestran los nombres de las variables con problemas, nunca sus valores.
  const problems = result.error.issues
    .map((issue) => `- ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');
  console.error(`Configuración de entorno inválida:\n${problems}`);
  process.exit(1);
}

module.exports = Object.freeze(result.data);
