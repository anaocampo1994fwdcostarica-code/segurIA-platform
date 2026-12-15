// Lee y valida las variables de entorno de la aplicación al arrancar.
// Si alguna falta o es inválida, el servidor NO inicia (doc FWD 01 §6).
// Las credenciales de migraciones NO se validan aquí: la aplicación no las necesita.
const { z } = require('zod');
const os = require('node:os');
const path = require('node:path');
const { checkEnvironmentTarget } = require('./environment-guard');
const { isManualWrapperAuthorized } = require('./manual-runtime-context');
const { SSL_MODES, resolveCa } = require('./db-tls');
const { checkDemoServerConfig } = require('./demo-config');
const { checkRemotePassword } = require('./remote-password');
const { PRICES } = require('./ai-pricing');
const { resolveLedgerFile } = require('./ai-ledger');
const { checkDemoAi, checkDemoStorage } = require('./demo-features');

// Secretos de firma (ADR 0010): base64url SIN relleno de 32 a 96 bytes aleatorios
// (43 a 128 caracteres). Sin valores por defecto: si faltan, el servidor no arranca.
// Generación: node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
const signingSecret = z
  .string()
  .regex(/^[A-Za-z0-9_-]{43,128}$/, 'debe ser base64url sin relleno de al menos 32 bytes')
  .refine((value) => Buffer.from(value, 'base64url').length >= 32, 'debe contener al menos 32 bytes')
  // Defensa contra marcadores evidentes (43 veces la misma letra, texto legible en minúsculas).
  // Un valor aleatorio de 43 caracteres carece de mayúsculas o minúsculas con probabilidad < 1e-9.
  .refine(
    (value) => new Set(value).size >= 16 && /[A-Z]/.test(value) && /[a-z]/.test(value),
    'no parece generado aleatoriamente',
  );
const publicIdentifier = z.string().regex(/^[a-z0-9-]{3,64}$/, 'solo minúsculas, dígitos y guiones');

// ADR 0025: lista EXACTA de direcciones de prueba autorizadas; nunca todo el dominio resend.dev.
const RESEND_TEST_RECIPIENTS = Object.freeze(['delivered@resend.dev', 'delivered+seguria@resend.dev']);

// ADR 0019: orígenes loopback EXACTOS a los que puede apuntar un enlace capturado. El 5173 es el
// puerto habitual del entorno manual; el 5174 es el predeterminado de `npm run dev:manual`.
const MANUAL_CAPTURE_PUBLIC_URLS = Object.freeze([
  'http://localhost:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5174',
]);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_ENV: z.enum(['development', 'manual', 'production', 'demo']).default('development'),
  // Loopback obligatorio salvo APP_ENV=demo|production, únicos que admiten 0.0.0.0 (ver abajo).
  HOST: z.enum(['127.0.0.1', 'localhost', '::1', '0.0.0.0']).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),

  // PostgreSQL: usuario de la aplicación (solo SELECT, INSERT, UPDATE, DELETE).
  DB_HOST: z.string().min(1),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(5432),
  DB_NAME: z.string().min(1),
  DB_APP_USER: z.string().min(1),
  DB_APP_PASSWORD: z.string().min(1),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),
  DB_POOL_IDLE_MS: z.coerce.number().int().min(1000).max(60000).default(10000),
  DB_POOL_ACQUIRE_MS: z.coerce.number().int().min(1000).max(60000).default(10000),
  // TLS (ADR 0020): 'disable' local; 'verify-full' exige CA. No existe modo sin verificación.
  DB_SSL_MODE: z.enum(SSL_MODES).default('disable'),
  DB_SSL_CA_FILE: z.string().optional(),
  DB_SSL_CA_PEM: z.string().optional(),
  SUPABASE_PROJECT_REF: z.string().optional(),
  EMAIL_PROVIDER: z.enum(['disabled', 'simulated', 'resend']).default('disabled'),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default('SegurIA <no-reply@localhost>'),
  EMAIL_TEST_RECIPIENT: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().trim().email().optional(),
  ),
  APP_PUBLIC_URL: z.string().url().default('http://localhost:5173'),
  // ADR 0025: activación explícita de la validación real de Resend en el entorno manual.
  EMAIL_RESEND_VALIDATION: z
    .enum(['false', 'true'])
    .default('false')
    .transform((value) => value === 'true'),
  // R43: aceptación explícita del riesgo de enviar tokens válidos con un remitente @resend.dev.
  EMAIL_AUTH_RESEND_DEV_APPROVED: z
    .enum(['false', 'true'])
    .default('false')
    .transform((value) => value === 'true'),
  DOCUMENT_STORAGE_PATH: z.preprocess((value) => (value === '' ? undefined : value), z.string().optional()),
  // ADR 0029: 'supabase' solo en demo; sin él, demo y producción no admiten cargas de PDF.
  DOCUMENT_STORAGE_DRIVER: z.enum(['local', 'supabase']).default('local'),
  SUPABASE_STORAGE_URL: z.preprocess((value) => (value === '' ? undefined : value), z.string().url().optional()),
  SUPABASE_STORAGE_SECRET_KEY: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.string().min(20).optional(),
  ),
  SUPABASE_STORAGE_BUCKET: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z
      .string()
      .regex(/^[a-z0-9-]{3,63}$/)
      .optional(),
  ),
  DOCUMENT_ENCRYPTION_KEY: z.preprocess((value) => (value === '' ? undefined : value), signingSecret.optional()),
  // ADR 0030: habilitación explícita de la IA en demo, solo con cuentas sintéticas.
  AI_DEMO_ENABLED: z
    .enum(['false', 'true'])
    .default('false')
    .transform((value) => value === 'true'),
  // Claves independientes para cifrado autenticado y búsqueda exacta de números de póliza.
  POLICY_NUMBER_ENCRYPTION_KEY: z.preprocess((value) => (value === '' ? undefined : value), signingSecret.optional()),
  POLICY_NUMBER_HMAC_KEY: z.preprocess((value) => (value === '' ? undefined : value), signingSecret.optional()),
  EMAIL_VERIFICATION_TTL_MINUTES: z.coerce.number().int().min(1).max(1440).default(1440),
  EMAIL_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(10000),
  MANUAL_CAPTURE_ENABLED: z
    .enum(['false', 'true'])
    .default('false')
    .transform((value) => value === 'true'),
  MANUAL_CAPTURE_OPERATOR_KEY: z.string().optional(),
  MANUAL_CAPTURE_RECIPIENTS: z.string().default(''),
  MANUAL_CAPTURE_TTL_MS: z.coerce.number().int().min(1000).max(86400000).default(900000),
  MANUAL_CAPTURE_MAX_ITEMS: z.coerce.number().int().min(1).max(10).default(10),

  // IA (ADR 0001 y 0022). Deshabilitada por defecto; 'simulated' nunca se presenta como IA real.
  LLM_PROVIDER: z.enum(['disabled', 'simulated', 'deepseek']).default('disabled'),
  DEEPSEEK_API_KEY: z.preprocess((value) => (value === '' ? undefined : value), z.string().min(8).optional()),
  LLM_MODEL: z
    .string()
    .regex(/^[A-Za-z0-9._-]{1,60}$/)
    .default('deepseek-flash'),
  LLM_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(60000),
  LLM_MAX_TOKENS: z.coerce.number().int().min(256).max(8192).default(8192),
  AI_MAX_INPUT_TOKENS: z.coerce.number().int().min(1000).max(200000).default(100000),
  // Presupuesto GLOBAL acumulado en USD (ADR 0024). Con 0 no se llama al proveedor real.
  AI_BUDGET_USD: z
    .string()
    .regex(/^\d{1,6}(\.\d{1,9})?$/, 'use un monto en USD, por ejemplo 0.10')
    .default('0'),
  // Libro local de gasto de otra base (p. ej. la evaluación real en seguria_test). Se descuenta del
  // presupuesto en cada reserva. Sin valor: activo con deepseek fuera de test y apagado en APP_ENV=demo;
  // cadena vacía u «off» lo apagan.
  AI_EXTERNAL_LEDGER_FILE: z.string().optional(),
  // ADR 0035: autorización explícita para consumir el proveedor REAL. 'off' (predeterminado): nada;
  // 'manual': solo lo que pide una persona; 'automatic': también eventos automáticos y recuperados.
  AI_REAL_EXECUTION: z.enum(['off', 'manual', 'automatic']).default('off'),
  // Libro compartido entre procesos y bases con el tope TOTAL de gasto real. Sin valor: en el perfil
  // local con deepseek fuera de test y apagado en APP_ENV=demo. Cadena vacía u «off» lo apagan.
  AI_SHARED_LEDGER_FILE: z.string().optional(),
  AI_TOTAL_CAP_USD: z
    .string()
    .regex(/^\d{1,6}(\.\d{1,9})?$/, 'use un monto en USD, por ejemplo 0.10')
    .default('0.10'),
  // Intentos por llamada al proveedor real. Con 1 no hay reintento automático: se detiene al primer error.
  AI_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(2).default(2),
  // Llamadas al proveedor por ejecución de una consulta, delegaciones y reintentos incluidos.
  AI_MAX_RUN_CALLS: z.coerce.number().int().min(1).max(10).default(10),
  AI_MAX_CONCURRENCY: z.coerce.number().int().min(1).max(10).default(2),
  AI_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).max(100).default(10),
  AI_DAILY_LIMIT: z.coerce.number().int().min(1).max(1000).default(60),

  // ADR 0034: orquestación interna de agentes por eventos de negocio. AGENT_JOBS_ENABLED sin valor:
  // activo en desarrollo y pruebas, apagado en demo y producción (ver el cálculo al final).
  AGENT_JOBS_ENABLED: z
    .enum(['false', 'true'])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === 'true')),
  AGENT_JOBS_INLINE: z
    .enum(['false', 'true'])
    .default('false')
    .transform((value) => value === 'true'),
  AGENT_JOBS_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
  AGENT_JOBS_LEASE_SECONDS: z.coerce.number().int().min(60).max(900).default(90),
  AGENT_JOBS_DRAIN_BATCH: z.coerce.number().int().min(1).max(20).default(3),
  // Tope de activaciones AUTOMÁTICAS por titular en 24 h y fracción del presupuesto reservada para
  // el Asistente y las solicitudes explícitas.
  AGENT_AUTO_DAILY_LIMIT: z.coerce.number().int().min(1).max(200).default(12),
  AGENT_AUTO_BUDGET_RESERVE_PCT: z.coerce.number().int().min(0).max(90).default(20),

  // M12 (ADR 0025): secreto de firma de n8n. Vacío: los endpoints internos no existen.
  AUTOMATION_HMAC_SECRET: z.preprocess((value) => (value === '' ? undefined : value), signingSecret.optional()),

  // HU-28 (ADR 0026): secreto del webhook de Resend. Vacío: la ruta no existe.
  RESEND_WEBHOOK_SECRET: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z
      .string()
      .regex(/^whsec_[A-Za-z0-9+/=]{24,}$/)
      .optional(),
  ),

  // Autenticación (ADR 0010).
  JWT_ACCESS_SECRET: signingSecret,
  CSRF_SECRET: signingSecret,
  JWT_ISSUER: publicIdentifier.default('seguria-api'),
  JWT_AUDIENCE: publicIdentifier.default('seguria-web'),
  // Solo se aceptan las cadenas exactas 'true' o 'false' (nunca "1", "yes" ni Boolean("false")).
  COOKIE_SECURE: z
    .enum(['false', 'true'])
    .default('false')
    .transform((value) => value === 'true'),
});

// Defensa: el servidor nunca debe recibir las credenciales del migrador (ADR 0005).
// Viven en .env.migrations y solo las carga sequelize-cli.
const FORBIDDEN_IN_SERVER = ['DB_MIGRATOR_USER', 'DB_MIGRATOR_PASSWORD'];
const leaked = FORBIDDEN_IN_SERVER.filter((name) => process.env[name] !== undefined);
if (leaked.length > 0) {
  console.error(
    `Configuración insegura: el servidor recibió credenciales del migrador (${leaked.join(', ')}).\n` +
      'Muévalas de .env a .env.migrations.',
  );
  process.exit(1);
}

const result = envSchema.safeParse(process.env);

if (!result.success) {
  // Solo se muestran los nombres de las variables con problemas, nunca sus valores.
  const problems = result.error.issues.map((issue) => `- ${issue.path.join('.')}: ${issue.message}`).join('\n');
  console.error(`Configuración de entorno inválida:\n${problems}`);
  process.exit(1);
}
if (result.data.EMAIL_PROVIDER === 'resend' && !result.data.RESEND_API_KEY) {
  console.error('Configuración de correo inválida: falta RESEND_API_KEY.');
  process.exit(1);
}
if (result.data.EMAIL_PROVIDER === 'resend' && !result.data.EMAIL_TEST_RECIPIENT) {
  console.error('EMAIL_TEST_RECIPIENT is required when EMAIL_PROVIDER=resend.');
  process.exit(1);
}
if (result.data.LLM_PROVIDER === 'deepseek' && !result.data.DEEPSEEK_API_KEY) {
  console.error('Configuración de IA inválida: falta DEEPSEEK_API_KEY.');
  process.exit(1);
}
if (result.data.LLM_PROVIDER === 'deepseek' && !Object.hasOwn(PRICES, result.data.LLM_MODEL)) {
  // Sin precio conocido no se puede estimar ni limitar el gasto.
  console.error('Configuración de IA inválida: LLM_MODEL no tiene un precio registrado.');
  process.exit(1);
}
const productionLike = result.data.NODE_ENV === 'production' || ['production', 'demo'].includes(result.data.APP_ENV);
const demoAi = result.data.APP_ENV === 'demo' && result.data.AI_DEMO_ENABLED;
if (result.data.LLM_PROVIDER !== 'disabled' && productionLike && !demoAi) {
  // Sin validación jurídica y contractual del proveedor, la IA solo opera en entornos locales.
  console.error('Configuración insegura: la IA permanece deshabilitada en demo y producción.');
  process.exit(1);
}
if ([result.data.JWT_ACCESS_SECRET, result.data.CSRF_SECRET].includes(result.data.AUTOMATION_HMAC_SECRET)) {
  console.error('Configuración insegura: AUTOMATION_HMAC_SECRET debe ser independiente.');
  process.exit(1);
}
if (result.data.JWT_ACCESS_SECRET === result.data.CSRF_SECRET) {
  console.error('Configuración insegura: JWT_ACCESS_SECRET y CSRF_SECRET deben ser independientes.');
  process.exit(1);
}
if (Boolean(result.data.POLICY_NUMBER_ENCRYPTION_KEY) !== Boolean(result.data.POLICY_NUMBER_HMAC_KEY)) {
  console.error('Configuración de pólizas inválida: configure ambas claves de póliza o ninguna.');
  process.exit(1);
}
if ((result.data.NODE_ENV === 'production' || result.data.APP_ENV === 'production') && !result.data.COOKIE_SECURE) {
  console.error('Configuración insegura: producción requiere COOKIE_SECURE=true.');
  process.exit(1);
}
if (result.data.APP_ENV === 'manual' && result.data.EMAIL_PROVIDER !== 'disabled') {
  // ADR 0025: solo Resend, solo con activación explícita, en loopback, desde el arranque
  // oficial, sin captura y hacia una dirección sintética de prueba de Resend.
  const publicHost = new URL(result.data.APP_PUBLIC_URL).hostname;
  const allowed =
    result.data.EMAIL_PROVIDER === 'resend' &&
    result.data.EMAIL_RESEND_VALIDATION &&
    result.data.NODE_ENV === 'development' &&
    result.data.HOST === '127.0.0.1' &&
    ['localhost', '127.0.0.1'].includes(publicHost) &&
    !result.data.MANUAL_CAPTURE_ENABLED &&
    isManualWrapperAuthorized() &&
    RESEND_TEST_RECIPIENTS.includes((result.data.EMAIL_TEST_RECIPIENT ?? '').toLowerCase());
  if (!allowed) {
    console.error(
      'Configuración insegura: APP_ENV=manual requiere EMAIL_PROVIDER=disabled o la validación de Resend del ADR 0025.',
    );
    process.exit(1);
  }
}
if (result.data.EMAIL_AUTH_RESEND_DEV_APPROVED && result.data.APP_ENV !== 'manual') {
  console.error('Configuración insegura: EMAIL_AUTH_RESEND_DEV_APPROVED solo se admite en APP_ENV=manual.');
  process.exit(1);
}

if (result.data.MANUAL_CAPTURE_ENABLED) {
  const recipients = result.data.MANUAL_CAPTURE_RECIPIENTS.split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  const validKey = /^[A-Za-z0-9_-]{43}$/.test(result.data.MANUAL_CAPTURE_OPERATOR_KEY ?? '');
  const validRecipients = recipients.length > 0 && recipients.every((value) => /^[^@\s]+@example\.test$/.test(value));
  const validContext =
    result.data.APP_ENV === 'manual' &&
    result.data.NODE_ENV === 'development' &&
    result.data.HOST === '127.0.0.1' &&
    result.data.PORT === 3001 &&
    MANUAL_CAPTURE_PUBLIC_URLS.includes(result.data.APP_PUBLIC_URL) &&
    result.data.EMAIL_PROVIDER === 'disabled' &&
    isManualWrapperAuthorized() &&
    result.data.MANUAL_CAPTURE_TTL_MS <= result.data.EMAIL_VERIFICATION_TTL_MINUTES * 60 * 1000;
  if (!validKey || !validRecipients || !validContext) {
    console.error('Configuración insegura: la captura manual requiere un contexto manual autorizado.');
    process.exit(1);
  }
}

// Barrera de entorno (ADR 0016): test solo con seguria_test y su usuario; fuera de test,
// nunca la base ni los usuarios de pruebas; en producción, nunca la base de desarrollo.
// Además (ADR 0020): fuera de demo, DB_HOST solo loopback y nunca Supabase.
const targetProblems = checkEnvironmentTarget({
  nodeEnv: result.data.NODE_ENV,
  appEnv: result.data.APP_ENV,
  database: result.data.DB_NAME,
  user: result.data.DB_APP_USER,
  role: 'app',
  host: result.data.DB_HOST,
  projectRef: result.data.SUPABASE_PROJECT_REF,
});
if (result.data.DOCUMENT_STORAGE_PATH) {
  const repositoryRoot = path.resolve(__dirname, '../../../');
  const configuredPath = path.resolve(result.data.DOCUMENT_STORAGE_PATH);
  const relativePath = path.relative(repositoryRoot, configuredPath);
  if (
    !path.isAbsolute(result.data.DOCUMENT_STORAGE_PATH) ||
    (relativePath !== '' && !relativePath.startsWith(`..${path.sep}`) && relativePath !== '..')
  ) {
    targetProblems.push('DOCUMENT_STORAGE_PATH debe ser una ruta absoluta fuera del repositorio');
  }
}
if (result.data.HOST === '0.0.0.0' && !['demo', 'production'].includes(result.data.APP_ENV)) {
  targetProblems.push('HOST=0.0.0.0 solo se permite con APP_ENV=demo o production');
}
if (result.data.APP_ENV === 'demo') {
  targetProblems.push(...checkDemoServerConfig(result.data, process.env));
  // Solo demo: alta entropía para el rol remoto. Las contraseñas locales no cambian.
  targetProblems.push(...checkRemotePassword(result.data.DB_APP_PASSWORD, 'DB_APP_PASSWORD'));
}

targetProblems.push(...checkDemoStorage(result.data), ...checkDemoAi(result.data));

let DB_SSL_CA;
if (result.data.DB_SSL_MODE === 'verify-full') {
  const ca = resolveCa({ file: result.data.DB_SSL_CA_FILE, pem: result.data.DB_SSL_CA_PEM });
  targetProblems.push(...ca.problems);
  DB_SSL_CA = ca.ca;
}
if (targetProblems.length > 0) {
  console.error(`Configuración de entorno insegura:\n${targetProblems.map((p) => `- ${p}`).join('\n')}`);
  process.exit(1);
}

const AGENT_JOBS_ENABLED = result.data.AGENT_JOBS_ENABLED ?? !productionLike;
// Libros de gasto en archivo: explícito manda; vacío u «off» los apaga; sin valor, apagados en la demo (ai-ledger.js).
const ledgerContext = {
  appEnv: result.data.APP_ENV,
  nodeEnv: result.data.NODE_ENV,
  llmProvider: result.data.LLM_PROVIDER,
};
const AI_EXTERNAL_LEDGER_FILE = resolveLedgerFile(result.data.AI_EXTERNAL_LEDGER_FILE, ledgerContext, () =>
  path.resolve(__dirname, '../../evals/.gasto-real.json'),
);

// Fuera de OneDrive: la sincronización puede romper el bloqueo exclusivo del archivo.
const AI_SHARED_LEDGER_FILE = resolveLedgerFile(result.data.AI_SHARED_LEDGER_FILE, ledgerContext, () =>
  path.join(process.env.LOCALAPPDATA ?? os.homedir(), 'SegurIA', 'ai-ledger.jsonl'),
);

module.exports = Object.freeze({
  ...result.data,
  AGENT_JOBS_ENABLED,
  AI_EXTERNAL_LEDGER_FILE,
  AI_SHARED_LEDGER_FILE,
  DB_SSL_CA,
});
