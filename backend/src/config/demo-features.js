// Funciones OPCIONALES de la demostración, apagadas por defecto y exclusivas de APP_ENV=demo:
// almacenamiento privado remoto (ADR 0029) e IA sobre datos sintéticos (ADR 0030). Funciones
// puras: devuelven problemas que nombran variables, nunca valores.
const { usdToNano } = require('./ai-pricing');

const DEMO_AI_LIMITS = Object.freeze({
  AI_DAILY_LIMIT: 20,
  AI_MAX_CONCURRENCY: 2,
  AI_RATE_LIMIT_PER_MINUTE: 5,
});
const DEMO_AI_MAX_BUDGET_USD = '1';
const OTHER_SECRETS = [
  'JWT_ACCESS_SECRET',
  'CSRF_SECRET',
  'POLICY_NUMBER_ENCRYPTION_KEY',
  'POLICY_NUMBER_HMAC_KEY',
  'AUTOMATION_HMAC_SECRET',
  'RESEND_WEBHOOK_SECRET',
  'SUPABASE_STORAGE_SECRET_KEY',
  'DB_APP_PASSWORD',
];

function checkDemoStorage(data) {
  if (data.DOCUMENT_STORAGE_DRIVER !== 'supabase') return [];
  const problems = [];
  if (data.APP_ENV !== 'demo') problems.push('DOCUMENT_STORAGE_DRIVER=supabase solo se admite con APP_ENV=demo');
  if (!data.SUPABASE_PROJECT_REF || data.SUPABASE_STORAGE_URL !== `https://${data.SUPABASE_PROJECT_REF}.supabase.co`)
    problems.push('SUPABASE_STORAGE_URL debe ser https://<SUPABASE_PROJECT_REF>.supabase.co');
  for (const name of ['SUPABASE_STORAGE_SECRET_KEY', 'SUPABASE_STORAGE_BUCKET', 'DOCUMENT_ENCRYPTION_KEY'])
    if (!data[name]) problems.push(`${name} es obligatoria con DOCUMENT_STORAGE_DRIVER=supabase`);
  const key = data.DOCUMENT_ENCRYPTION_KEY;
  // AES-256 exige exactamente 32 bytes; otros secretos admiten más.
  if (key && Buffer.from(key, 'base64url').length !== 32)
    problems.push('DOCUMENT_ENCRYPTION_KEY debe tener exactamente 32 bytes');
  if (key && OTHER_SECRETS.some((name) => data[name] === key))
    problems.push('DOCUMENT_ENCRYPTION_KEY debe ser independiente');
  return problems;
}

function checkDemoAi(data) {
  if (!data.AI_DEMO_ENABLED) return [];
  const problems = [];
  if (data.APP_ENV !== 'demo') problems.push('AI_DEMO_ENABLED solo se admite con APP_ENV=demo');
  for (const [name, max] of Object.entries(DEMO_AI_LIMITS))
    if (data[name] > max) problems.push(`${name} no puede superar ${max} en demo`);
  if (data.LLM_PROVIDER === 'deepseek') {
    const budget = usdToNano(data.AI_BUDGET_USD);
    if (budget <= 0n || budget > usdToNano(DEMO_AI_MAX_BUDGET_USD))
      problems.push(`AI_BUDGET_USD debe ser mayor que 0 y no superar ${DEMO_AI_MAX_BUDGET_USD} en demo`);
  }
  return problems;
}

module.exports = { DEMO_AI_LIMITS, checkDemoAi, checkDemoStorage };
