// Sonda de privilegios del MIGRADOR de pruebas, ejecutada en un proceso hijo para que el
// proceso de Jest nunca reciba sus credenciales. Usa database.test.js, que antes verifica
// la identidad efectiva (seguria_test, seguria_test_migrator, marcador).
// Cada intento se hace dentro de una transacción con ROLLBACK: aunque una barrera fallara,
// nada queda persistido. Hacia seguria_dev SOLO se intenta conectar (sin consultas).
// Imprime un JSON con los códigos de resultado; nunca credenciales.
const { Client } = require('pg');
const buildTestConfig = require('../../src/config/database.test.js');

async function attempt(client, sql) {
  await client.query('BEGIN');
  try {
    await client.query(sql);
    return 'ok';
  } catch (err) {
    return err.code ?? 'error';
  } finally {
    await client.query('ROLLBACK');
  }
}

(async () => {
  const { test: cfg } = await buildTestConfig();
  const base = { host: cfg.host, port: cfg.port, user: cfg.username, password: cfg.password };
  const result = {};

  const client = new Client({ ...base, database: cfg.database, application_name: 'seguria-test-probe' });
  await client.connect();
  try {
    result.commentOnDatabase = await attempt(client, "COMMENT ON DATABASE seguria_test IS 'manipulado'");
    // Permitido a propósito (GRANT CREATE, requerido por sequelize-cli); se revierte con ROLLBACK.
    result.createSchema = await attempt(client, 'CREATE SCHEMA probe_schema');
    const privileges = await client.query(
      `SELECT has_database_privilege(current_user, 'seguria_test', 'CREATE') AS migrator_create,
              has_database_privilege('seguria_test_app', 'seguria_test', 'CREATE') AS app_create,
              has_database_privilege('seguria_test_app', 'seguria_test', 'TEMPORARY') AS app_temp`,
    );
    Object.assign(result, privileges.rows[0]);
    result.createTableInPublic = await attempt(client, 'CREATE TABLE public.probe_table (id int)');
    result.alterDatabase = await attempt(client, 'ALTER DATABASE seguria_test CONNECTION LIMIT 1');
    const { rows } = await client.query(
      "SELECT shobj_description((SELECT oid FROM pg_database WHERE datname = 'seguria_test'), 'pg_database') AS marker",
    );
    result.markerAfter = rows[0].marker;
  } finally {
    await client.end();
  }

  const dev = new Client({ ...base, database: 'seguria_dev', connectionTimeoutMillis: 5_000 });
  try {
    await dev.connect();
    result.connectToDev = 'ok';
  } catch (err) {
    result.connectToDev = err.code ?? 'error';
  } finally {
    await dev.end().catch(() => {});
  }

  process.stdout.write(`PROBE_RESULT ${JSON.stringify(result)}\n`);
})().catch((err) => {
  process.stderr.write(`Sonda fallida: ${err.code ?? err.name}\n`);
  process.exit(1);
});
