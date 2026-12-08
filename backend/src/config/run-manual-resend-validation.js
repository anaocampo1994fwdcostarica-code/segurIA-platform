// Validación controlada de Resend en seguria_manual (ADR 0025, opción A). Tres acciones:
//   prepare   : crea la cuenta sintética ya verificada, su preferencia y una póliza ficticia.
//   preflight : antes de enviar, comprueba la configuración sin imprimir valores.
//   close     : apaga Resend y vacía la clave en .env.manual.
// No añade rutas ni cambia las reglas de verificación: solo se ejecuta a mano en este equipo.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { loadEnvFilesStrict } = require('./env-files');
const { checkManualIdentity, IDENTITY_SQL } = require('./environment-guard');
const { authorizeManualWrapper } = require('./manual-runtime-context');

const backendDir = path.resolve(__dirname, '..', '..');
const EMAIL = 'delivered+seguria@resend.dev';
const FULL_NAME = 'Destinatario Sintético Resend';
const NOTIFICATION_TYPE = 'policy_renewal';
const RENEWAL_IN_DAYS = 20;
const CLOSED_VALUES = Object.freeze({
  RESEND_API_KEY: '',
  EMAIL_PROVIDER: 'disabled',
  EMAIL_RESEND_VALIDATION: 'false',
  EMAIL_AUTH_RESEND_DEV_APPROVED: 'false',
  EMAIL_TEST_RECIPIENT: '',
  EMAIL_FROM: '"SegurIA <no-reply@example.test>"',
});

const costaRicaDate = (date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Costa_Rica' }).format(date);

/** Reescribe solo las variables de cierre; conserva el resto del archivo tal cual. */
function closeEnvContent(content) {
  const newline = content.includes('\r\n') ? '\r\n' : '\n';
  let result = content;
  for (const [name, value] of Object.entries(CLOSED_VALUES)) {
    // Todas las apariciones: una línea repetida no puede conservar la clave.
    const line = new RegExp(`^[ \\t]*(?:export[ \\t]+)?${name}[ \\t]*=[^\\r\\n]*`, 'gm');
    if (line.test(result)) result = result.replace(line, () => `${name}=${value}`);
    else {
      if (result && !result.endsWith('\n')) result += newline;
      result += `${name}=${value}${newline}`;
    }
  }
  return result;
}

function close(file = path.join(backendDir, '.env.manual')) {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const content = decoder.decode(fs.readFileSync(file));
  const temporary = `${file}.tmp`;
  try {
    fs.writeFileSync(temporary, closeEnvContent(content), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(temporary, file);
  } finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}

/** Condiciones para el único envío. Devuelve solo nombres de comprobación y verdadero/falso. */
function checkSendConfiguration(env) {
  return {
    manual: env.APP_ENV === 'manual',
    proveedorResend: env.EMAIL_PROVIDER === 'resend',
    validacionActivada: env.EMAIL_RESEND_VALIDATION === true,
    destinatarioExacto: env.EMAIL_TEST_RECIPIENT?.toLowerCase() === EMAIL,
    // El bloqueo de tokens depende del remitente de pruebas: debe ser @resend.dev.
    remitenteDePruebas: /@resend\.dev>?\s*$/i.test(env.EMAIL_FROM ?? ''),
    tokensSinAprobar: env.EMAIL_AUTH_RESEND_DEV_APPROVED === false,
    capturaApagada: env.MANUAL_CAPTURE_ENABLED === false,
    hayClave: Boolean(env.RESEND_API_KEY),
  };
}

function loadRuntime() {
  const loaded = loadEnvFilesStrict(backendDir, ['.env.manual']);
  const problems = [...loaded.missing, ...loaded.conflicts, ...loaded.unexpected];
  if (problems.length || process.env.APP_ENV !== 'manual') {
    throw new Error(`Configuración manual rechazada: ${problems.join(', ') || 'APP_ENV debe ser manual'}`);
  }
  authorizeManualWrapper();
  const env = require('./env');
  const { sequelize } = require('../database/models');
  return { env, sequelize };
}

async function selectRows(sequelize, sql, replacements, transaction) {
  const [rows] = await sequelize.query(sql, { replacements, transaction });
  return rows;
}

async function assertManualDatabase(sequelize) {
  const [identity] = await selectRows(sequelize, IDENTITY_SQL);
  const problems = checkManualIdentity(identity, 'app');
  if (problems.length) throw new Error(`Objetivo manual rechazado: ${problems.join('; ')}`);
}

async function findAccount(sequelize, now = new Date()) {
  const [account] = await selectRows(
    sequelize,
    `SELECT u.id, u.full_name AS "fullName", u.role, u.status,
            (u.email_verified_at IS NOT NULL) AS verified,
            (SELECT count(*)::int FROM policies p WHERE p.owner_user_id = u.id) AS policies,
            (SELECT count(*)::int FROM notifications n WHERE n.user_id = u.id) AS notifications,
            EXISTS (SELECT 1 FROM notification_preferences f
                     WHERE f.user_id = u.id AND f.type = :type AND f.email_enabled) AS "emailEnabled",
            EXISTS (SELECT 1 FROM policies p WHERE p.owner_user_id = u.id
                     AND p.renewal_date BETWEEN :from AND :to) AS "renewalSoon"
       FROM users u WHERE u.email = :email`,
    {
      email: EMAIL,
      type: NOTIFICATION_TYPE,
      // La misma ventana de 30 días que usa el disparo de renovaciones.
      from: costaRicaDate(now),
      to: costaRicaDate(new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)),
    },
  );
  return account ?? null;
}

async function createAccount(sequelize, passwordHash) {
  return sequelize.transaction(async (transaction) => {
    const versions = await selectRows(
      sequelize,
      `SELECT d.document_type AS type, v.id FROM legal_documents d
         JOIN legal_document_versions v ON v.legal_document_id = d.id
        WHERE d.status = 'published' AND v.status = 'published'
          AND d.document_type IN ('terms_and_conditions','privacy_notice')`,
      {},
      transaction,
    );
    const byType = Object.fromEntries(versions.map((row) => [row.type, row.id]));
    if (!byType.terms_and_conditions || !byType.privacy_notice) {
      throw new Error('Faltan versiones legales sintéticas publicadas.');
    }
    // Sin ON CONFLICT: una colisión cancela y nunca modifica una cuenta existente.
    const [user] = await selectRows(
      sequelize,
      `INSERT INTO users (email, full_name, password_hash, role, status, email_verified_at)
       VALUES (:email, :fullName, :passwordHash, 'insured', 'active', now()) RETURNING id`,
      { email: EMAIL, fullName: FULL_NAME, passwordHash },
      transaction,
    );
    for (const [purpose, decision] of [
      ['terms_and_conditions', 'granted'],
      ['privacy_notice', 'presented'],
    ]) {
      await selectRows(
        sequelize,
        `INSERT INTO user_consents (user_id, legal_document_version_id, purpose, decision, granted_at)
         VALUES (:userId, :versionId, :purpose, :decision, now())`,
        { userId: user.id, versionId: byType[purpose], purpose, decision },
        transaction,
      );
    }
    await selectRows(
      sequelize,
      `INSERT INTO notification_preferences (user_id, type, email_enabled) VALUES (:userId, :type, true)`,
      { userId: user.id, type: NOTIFICATION_TYPE },
      transaction,
    );
    return user.id;
  });
}

/** La póliza pasa por el servicio oficial: queda con su PDF y su versión, como las demás. */
async function createSyntheticPolicy(userId, now) {
  const policies = require('../modules/insurance-policies/policy.service');
  const { buildAccessContext } = require('../shared/access/access-context');
  const { createPolicyPdf } = require('../../scripts/synthetic-policy-pdf');
  const ctx = buildAccessContext({ userId, sessionId: crypto.randomUUID(), role: 'insured' });
  const buffer = Buffer.from(createPolicyPdf());
  await policies.create(
    ctx,
    {
      policyType: 'medical',
      policyNumber: 'SINTETICA-RESEND-001',
      startDate: costaRicaDate(now),
      renewalDate: costaRicaDate(new Date(now.getTime() + RENEWAL_IN_DAYS * 24 * 60 * 60 * 1000)),
    },
    { buffer, size: buffer.length, mimetype: 'application/pdf' },
  );
}

async function prepare(sequelize, now = new Date()) {
  await assertManualDatabase(sequelize);
  let account = await findAccount(sequelize, now);
  if (account && (account.fullName !== FULL_NAME || account.role !== 'insured')) {
    throw new Error('Ya existe una cuenta ajena a esta validación con esa dirección; no se modifica.');
  }
  if (account && (account.status !== 'active' || !account.verified)) {
    throw new Error('La cuenta de validación no está activa y verificada; no se modifica.');
  }
  if (account?.policies) return 'ya-preparada';
  if (!account) {
    const { hashPassword } = require('../modules/identity-access/password.service');
    // Contraseña aleatoria que no se conserva: nadie necesita iniciar sesión con esta cuenta.
    account = { id: await createAccount(sequelize, await hashPassword(crypto.randomBytes(32).toString('base64url'))) };
  }
  await createSyntheticPolicy(account.id, now);
  return 'preparada';
}

/** Comprueba, con la red bloqueada, que los correos con token siguen sin salir. */
async function checkTokensBlocked(mailer) {
  const realFetch = global.fetch;
  let calls = 0;
  global.fetch = async () => {
    calls += 1;
    throw new Error('red bloqueada durante la comprobación');
  };
  const probe = { to: EMAIL, token: 'x'.repeat(43), expiresAt: new Date(), issuedAt: new Date(), userId: 'sondeo' };
  try {
    const results = [];
    for (const send of [mailer.sendPasswordResetEmail, mailer.sendVerificationEmail]) {
      results.push(await send(probe).catch(() => ({ blocked: false })));
    }
    return calls === 0 && results.every((result) => result.blocked === true && result.accepted === false);
  } finally {
    global.fetch = realFetch;
  }
}

async function preflight({ env, sequelize }) {
  await assertManualDatabase(sequelize);
  const mailer = require('../modules/notifications/notifications.service');
  const account = await findAccount(sequelize);
  const [open] = await selectRows(
    sequelize,
    `SELECT count(*)::int AS total FROM notifications
      WHERE channel = 'email' AND sent_at IS NULL AND delivery_status IN ('pending','failed')`,
  );
  return {
    ...checkSendConfiguration(env),
    soloEseDestinatario: mailer.canEmail(EMAIL) && !mailer.canEmail('asegurado.a@example.test'),
    tokensBloqueados: await checkTokensBlocked(mailer),
    cuentaLista: Boolean(account?.verified && account.status === 'active' && account.policies === 1),
    preferenciaActiva: account?.emailEnabled === true,
    renovacionEnVentana: account?.renewalSoon === true,
    sinAvisosPrevios: account?.notifications === 0,
    sinCorreosPendientes: open.total === 0,
  };
}

async function main([action]) {
  if (action === 'close') {
    close();
    console.log('Resend apagado y clave vaciada en .env.manual. Reinicie el backend.');
    return;
  }
  if (!['prepare', 'preflight'].includes(action)) throw new Error('Acción: prepare, preflight o close.');
  const runtime = loadRuntime();
  try {
    if (action === 'prepare') {
      console.log(`Cuenta de validación ${await prepare(runtime.sequelize)} en seguria_manual: ${EMAIL}`);
      console.log('Orden: editar .env.manual, reiniciar el backend, preflight y un solo disparo de renovaciones.');
      console.log('Hasta entonces, no ejecutar ni publicar workflows.');
      return;
    }
    const checks = await preflight(runtime);
    console.table(checks);
    if (!Object.values(checks).every(Boolean)) throw new Error('No enviar: hay comprobaciones sin cumplir.');
    console.log('Listo para el único envío.');
  } finally {
    await runtime.sequelize.close();
  }
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    // Solo el mensaje: un error de base de datos podría incluir valores en sus detalles.
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  CLOSED_VALUES,
  EMAIL,
  checkSendConfiguration,
  checkTokensBlocked,
  close,
  closeEnvContent,
  main,
  preflight,
  prepare,
};
