// Nombres visibles de demostración en seguria_manual: apply | revert | status.
// Solo cambia nombres visibles: las fixtures (por correo y cédula sintética) y los registros de
// ensayo identificados, si existen. No toca UUID, correos, contraseñas, roles, membresías,
// relaciones, importes, coberturas, documentos, fuentes ni historial.
const { Client } = require('pg');
const { assertManualMigrationIdentity, loadManualMigrationEnv } = require('./manual-migration-config');
const { ORGANIZATIONS, USERS, validateTarget } = require('./run-manual-access-fixtures');

const ADVISORY_LOCK = 202612081901;
const IDENTITY_SQL = `
  SELECT current_database() AS database, current_user AS "currentUser", session_user AS "sessionUser",
    shobj_description((SELECT oid FROM pg_database WHERE datname=current_database()), 'pg_database') AS marker,
    inet_server_addr()::text AS "serverAddress"`;

// Creados desde la interfaz durante ensayos: no tienen fixture propia y pueden no existir.
// Sin `key`, la fila se localiza por su nombre y se actualiza por su id.
const organization = (key, legacyName, name) => ({
  table: 'public.organizations',
  column: 'name',
  keyColumn: 'legal_id',
  key,
  name,
  legacyName,
  optional: true,
});
const byName = (table, legacyName, name) => ({ table, column: 'name', name, legacyName, optional: true });
const REHEARSAL_RECORDS = Object.freeze([
  organization('SYNTH-C08-ORG', 'Organización Ficticia Ensayo C08', 'Aseguradora Cumbrearco'),
  organization('SINT-DES-99d3af', 'Organizacion Desechable', 'Organización Archivada'),
  byName('public.insurance_products', 'Plan Médico Ficticio C08', 'Plan Médico Esencial'),
  byName('public.assistance_providers', 'Clínica Ficticia C08', 'Clínica Brisalud'),
  byName('public.assistance_contacts', 'Contacto Ficticio', 'Central de Orientación'),
]);

const TARGETS = Object.freeze([
  ...ORGANIZATIONS.map(({ legalId, name, legacyName }) => ({
    table: 'public.organizations',
    column: 'name',
    keyColumn: 'legal_id',
    key: legalId,
    name,
    legacyName,
  })),
  ...USERS.map(({ email, name, legacyName }) => ({
    table: 'public.users',
    column: 'full_name',
    keyColumn: 'email',
    key: email,
    name,
    legacyName,
  })),
  ...REHEARSAL_RECORDS,
]);

/** Renombra en una transacción. Se detiene sin cambios ante una fixture ausente, un duplicado o un nombre ajeno. */
async function renameFixtures(client, action) {
  if (!['apply', 'revert', 'status'].includes(action)) throw new Error('Acción no admitida: apply, revert o status.');
  await client.query('BEGIN');
  try {
    await client.query('SELECT pg_advisory_xact_lock($1)', [ADVISORY_LOCK]);
    validateTarget((await client.query(IDENTITY_SQL)).rows[0]);
    const pending = [];
    let total = 0;
    for (const target of TARGETS) {
      const { rows } = await client.query(
        target.key
          ? `SELECT ${target.column} AS current FROM ${target.table} WHERE ${target.keyColumn} = $1 FOR UPDATE`
          : `SELECT id, ${target.column} AS current FROM ${target.table} WHERE ${target.column} = ANY($1) FOR UPDATE`,
        [target.key ?? [target.name, target.legacyName]],
      );
      if (rows.length === 0 && target.optional) continue;
      if (rows.length !== 1 || ![target.name, target.legacyName].includes(rows[0].current)) {
        throw new Error('Un registro falta, está duplicado o tiene un nombre no reconocido; no se modificó nada.');
      }
      total += 1;
      const wanted = action === 'revert' ? target.legacyName : target.name;
      if (rows[0].current !== wanted) {
        pending.push({
          ...target,
          wanted,
          keyColumn: target.key ? target.keyColumn : 'id',
          key: target.key ?? rows[0].id,
        });
      }
    }
    if (action !== 'status') {
      for (const target of pending) {
        await client.query(`UPDATE ${target.table} SET ${target.column} = $1 WHERE ${target.keyColumn} = $2`, [
          target.wanted,
          target.key,
        ]);
      }
    }
    await client.query('COMMIT');
    return { changed: action === 'status' ? 0 : pending.length, pending: pending.length, total };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  }
}

async function main(action = process.argv[2] ?? 'status') {
  let client;
  try {
    const config = loadManualMigrationEnv();
    await assertManualMigrationIdentity(config);
    client = new Client({
      host: config.DB_HOST,
      port: config.DB_PORT,
      database: config.DB_NAME,
      user: config.DB_MIGRATOR_USER,
      password: config.DB_MIGRATOR_PASSWORD,
      connectionTimeoutMillis: 5000,
      application_name: 'seguria-manual-demo-identity',
    });
    await client.connect();
    const result = await renameFixtures(client, action);
    console.log(
      `Identidad de demostración (${action}): ${result.changed} cambiadas, ${result.pending} distintas del objetivo, ${result.total} revisadas.`,
    );
  } catch (error) {
    console.error(`No se cambió la identidad de demostración: ${error.message}`);
    process.exitCode = 1;
  } finally {
    await client?.end().catch(() => {});
  }
}

if (require.main === module) main();

module.exports = { TARGETS, main, renameFixtures };
