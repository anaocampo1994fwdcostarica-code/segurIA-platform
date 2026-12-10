const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { Client } = require('pg');
const { assertManualMigrationIdentity, loadManualMigrationEnv } = require('./manual-migration-config');
const { checkManualIdentity } = require('./environment-guard');
const { hashPassword } = require('../modules/identity-access/password.service');

const ADVISORY_LOCK = 202612071801;
// La lista oficial es la carpeta de migraciones del repositorio: el historial de la base debe
// coincidir exactamente con ella (ni migraciones pendientes ni desconocidas).
const MIGRATIONS = Object.freeze(
  fs
    .readdirSync(path.resolve(__dirname, '../database/migrations'))
    .filter((name) => name.endsWith('.js'))
    .sort(),
);
const ORGANIZATIONS = Object.freeze([
  {
    key: 'north',
    name: 'Aseguradora Altura',
    legacyName: 'Aseguradora Ficticia Norte',
    legalId: 'SYNTH-MANUAL-ORG-01',
  },
  {
    key: 'south',
    name: 'Aseguradora Brisanova',
    legacyName: 'Aseguradora Ficticia Sur',
    legalId: 'SYNTH-MANUAL-ORG-02',
  },
]);
const USERS = Object.freeze([
  {
    key: 'insured-a',
    email: 'asegurado.a@example.test',
    name: 'Valeria Solís',
    legacyName: 'Asegurado Sintético A',
    role: 'insured',
  },
  {
    key: 'insured-b',
    email: 'asegurado.b@example.test',
    name: 'Daniel Rojas',
    legacyName: 'Asegurado Sintético B',
    role: 'insured',
  },
  {
    key: 'manager-a',
    email: 'gestor.a@example.test',
    name: 'Andrés Vargas',
    legacyName: 'Gestor Sintético A',
    role: 'insurer_manager',
    organization: 'north',
  },
  {
    key: 'manager-b',
    email: 'gestor.b@example.test',
    name: 'Laura Méndez',
    legacyName: 'Gestor Sintético B',
    role: 'insurer_manager',
    organization: 'south',
  },
  {
    key: 'platform-admin',
    email: 'admin.plataforma@example.test',
    name: 'Gabriel Navarro',
    legacyName: 'Administradora Sintética',
    role: 'platform_admin',
  },
]);
const EMAILS = Object.freeze(USERS.map(({ email }) => email));

function sameList(actual, expected) {
  return actual.length === expected.length && expected.every((item, index) => actual[index] === item);
}

function validateTarget(identity) {
  const problems = checkManualIdentity(identity, 'migrator');
  if (identity.serverAddress !== '127.0.0.1/32' && identity.serverAddress !== '127.0.0.1') {
    problems.push('la conexión no proviene del loopback IPv4 esperado');
  }
  if (problems.length) throw new Error(`Objetivo manual rechazado: ${problems.join('; ')}`);
}

function validateMigrationNames(names) {
  if (!sameList(names, MIGRATIONS))
    throw new Error(`El historial de seguria_manual no coincide con las ${MIGRATIONS.length} migraciones oficiales.`);
}

function classifyFixtureState({ users, organizations, memberships }) {
  if (users.length === 0 && organizations.length === 0 && memberships.length === 0) return 'empty';
  const usersMatch =
    users.length === USERS.length &&
    USERS.every((expected) => {
      const actual = users.find((user) => user.email === expected.email);
      return actual && actual.role === expected.role && actual.status === 'active' && actual.verified;
    });
  const orgsMatch =
    organizations.length === ORGANIZATIONS.length &&
    ORGANIZATIONS.every((expected) => {
      const actual = organizations.find((org) => org.legal_id === expected.legalId);
      return actual && [expected.name, expected.legacyName].includes(actual.name) && actual.is_active;
    });
  const membershipsMatch =
    memberships.length === 2 &&
    USERS.filter((user) => user.organization).every((expected) => {
      const actual = memberships.find((membership) => membership.email === expected.email);
      return actual && actual.legal_id === ORGANIZATIONS.find((org) => org.key === expected.organization).legalId;
    });
  if (usersMatch && orgsMatch && membershipsMatch) return 'complete';
  throw new Error(
    'Se encontraron filas parciales o colisiones en el conjunto de fixtures; no se modificó ninguna cuenta.',
  );
}

function credentialTarget(email) {
  if (!EMAILS.includes(email)) throw new Error('Cuenta fuera del conjunto autorizado de fixtures.');
  return `Windows Credential Manager: SegurIA.ManualFixture.${email}`;
}

function credentialScriptPath() {
  return path.resolve(__dirname, '../../scripts/manual-fixture-credentials.ps1');
}

function runCredentialHelper(action, input) {
  const result = spawnSync(
    'powershell.exe',
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-File', credentialScriptPath(), action],
    { input, encoding: 'utf8', windowsHide: true, maxBuffer: 32 * 1024 },
  );
  if (result.error || result.status !== 0) {
    throw new Error(`No se pudo usar Windows Credential Manager (${action}); no se muestran credenciales.`);
  }
  return result.stdout.trim();
}

function credentialState() {
  const state = runCredentialHelper('exists');
  if (!['none', 'complete', 'partial'].includes(state))
    throw new Error('No se pudo inspeccionar Windows Credential Manager.');
  return state;
}

function getCredentials() {
  const plaintext = runCredentialHelper('read');
  let credentials;
  try {
    credentials = JSON.parse(plaintext);
  } catch {
    throw new Error('El almacén local de credenciales no pudo validarse.');
  }
  if (!sameList(Object.keys(credentials).sort(), [...EMAILS].sort())) {
    throw new Error('El almacén DPAPI no contiene exactamente las cuentas de este conjunto de fixtures.');
  }
  return credentials;
}

async function inspect(client) {
  const identity = (
    await client.query(`
    SELECT current_database() AS database, current_user AS "currentUser",
      session_user AS "sessionUser",
      shobj_description((SELECT oid FROM pg_database WHERE datname=current_database()), 'pg_database') AS marker,
      inet_server_addr()::text AS "serverAddress"
  `)
  ).rows[0];
  validateTarget(identity);
  const migrations = (await client.query('SELECT name FROM seguria_meta."SequelizeMeta" ORDER BY name')).rows.map(
    (row) => row.name,
  );
  validateMigrationNames(migrations);
  const users = (
    await client.query(
      'SELECT id,email,role,status,(email_verified_at IS NOT NULL) AS verified FROM public.users WHERE email = ANY($1::text[]) ORDER BY email',
      [EMAILS],
    )
  ).rows;
  const legalIds = ORGANIZATIONS.map(({ legalId }) => legalId);
  const organizations = (
    await client.query(
      'SELECT id,name,legal_id,is_active FROM public.organizations WHERE legal_id = ANY($1::text[]) ORDER BY legal_id',
      [legalIds],
    )
  ).rows;
  const memberships = (
    await client.query(
      `SELECT u.email,o.legal_id FROM public.organization_memberships m
       JOIN public.users u ON u.id=m.user_id JOIN public.organizations o ON o.id=m.organization_id
       WHERE u.email = ANY($1::text[]) ORDER BY u.email`,
      [EMAILS],
    )
  ).rows;
  const state = classifyFixtureState({ users, organizations, memberships });
  const versions = (
    await client.query(`
    SELECT d.document_type,v.id FROM public.legal_documents d
      JOIN public.legal_document_versions v ON v.legal_document_id=d.id
    WHERE d.status='published' AND v.status='published'
      AND d.document_type IN ('terms_and_conditions','privacy_notice')
    ORDER BY d.document_type
  `)
  ).rows;
  if (state === 'empty' && new Set(versions.map((row) => row.document_type)).size !== 2) {
    throw new Error('Faltan versiones legales sintéticas publicadas; no se crearán usuarios.');
  }
  return { identity, migrations, users, organizations, memberships, versions, state };
}

function createPassword() {
  return crypto.randomBytes(32).toString('base64url');
}

async function createFixtures(client, credentials, versions, storeCredentials) {
  await client.query('BEGIN');
  try {
    await client.query('SELECT pg_advisory_xact_lock($1)', [ADVISORY_LOCK]);
    const current = await inspect(client);
    if (current.state !== 'empty')
      throw new Error('El conjunto de fixtures cambió antes de la escritura; se cancela sin sobrescribir datos.');
    const orgByKey = {};
    for (const organization of ORGANIZATIONS) {
      const result = await client.query(
        `INSERT INTO public.organizations (name,legal_id,is_active)
         VALUES ($1,$2,true) RETURNING id`,
        [organization.name, organization.legalId],
      );
      orgByKey[organization.key] = result.rows[0].id;
    }
    const userByEmail = {};
    for (const user of USERS) {
      const passwordHash = await hashPassword(credentials[user.email]);
      const result = await client.query(
        `INSERT INTO public.users (email,full_name,password_hash,role,status,email_verified_at)
         VALUES ($1,$2,$3,$4,'active',now()) RETURNING id`,
        [user.email, user.name, passwordHash, user.role],
      );
      userByEmail[user.email] = result.rows[0].id;
    }
    for (const manager of USERS.filter((user) => user.organization)) {
      await client.query('INSERT INTO public.organization_memberships (user_id,organization_id) VALUES ($1,$2)', [
        userByEmail[manager.email],
        orgByKey[manager.organization],
      ]);
    }
    const versionByType = Object.fromEntries(versions.map(({ document_type, id }) => [document_type, id]));
    for (const insured of USERS.filter((user) => user.role === 'insured')) {
      for (const [documentType, decision] of [
        ['terms_and_conditions', 'granted'],
        ['privacy_notice', 'presented'],
      ]) {
        await client.query(
          `INSERT INTO public.user_consents
            (user_id,legal_document_version_id,purpose,decision,granted_at)
           VALUES ($1,$2,$3,$4,now())`,
          [userByEmail[insured.email], versionByType[documentType], documentType, decision],
        );
      }
    }
    if (storeCredentials) {
      runCredentialHelper('store', JSON.stringify(credentials));
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  }
}

async function main() {
  let config;
  try {
    config = loadManualMigrationEnv();
    await assertManualMigrationIdentity(config);
  } catch (error) {
    console.error(`Fixtures rechazados: ${error.message}`);
    process.exitCode = 1;
    return;
  }
  credentialTarget(EMAILS[0]);
  const client = new Client({
    host: config.DB_HOST,
    port: config.DB_PORT,
    database: config.DB_NAME,
    user: config.DB_MIGRATOR_USER,
    password: config.DB_MIGRATOR_PASSWORD,
    connectionTimeoutMillis: 5000,
    application_name: 'seguria-manual-access-fixtures',
  });
  try {
    await client.connect();
    const state = await inspect(client);
    const savedCredentialState = credentialState();
    if (savedCredentialState === 'partial')
      throw new Error('Hay credenciales parciales; se rechaza modificar cuentas o credenciales.');
    let credentials = savedCredentialState === 'complete' ? getCredentials() : null;
    if (state.state === 'complete') {
      if (!credentials)
        throw new Error('Las cuentas fixture existen, pero faltan credenciales locales; se rechaza restablecerlas.');
      console.log(
        `Fixtures ya preparados sin cambios. Cuentas: ${EMAILS.join(', ')}. Credenciales en Windows Credential Manager.`,
      );
      return;
    }
    if (!credentials) credentials = Object.fromEntries(EMAILS.map((email) => [email, createPassword()]));
    for (const email of EMAILS) await hashPassword(credentials[email]);
    await createFixtures(client, credentials, state.versions, savedCredentialState === 'none');
    console.log(
      `Creados 5 usuarios sintéticos, 2 organizaciones y 2 membresías en seguria_manual. Cuentas: ${EMAILS.join(', ')}. Credenciales en Windows Credential Manager.`,
    );
  } catch (error) {
    console.error(`No se prepararon fixtures manuales: ${error.message}`);
    process.exitCode = 1;
  } finally {
    await client.end().catch(() => {});
  }
}

if (require.main === module)
  main().catch((error) => {
    console.error(`No se prepararon fixtures manuales: ${error.message}`);
    process.exitCode = 1;
  });

module.exports = {
  EMAILS,
  MIGRATIONS,
  ORGANIZATIONS,
  USERS,
  classifyFixtureState,
  credentialTarget,
  main,
  validateMigrationNames,
  validateTarget,
};
