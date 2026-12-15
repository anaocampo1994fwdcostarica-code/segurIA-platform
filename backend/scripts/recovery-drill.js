// RNF-14: simulacro de restauración en un clúster PostgreSQL DESECHABLE (initdb), con puerto propio y
// credenciales efímeras en memoria. No se conecta a ningún servidor existente: no puede tocar
// seguria_dev, seguria_manual, seguria_test ni Supabase. Solo admite respaldos de datos sintéticos.
//
// Uso (desde backend/):
//   node scripts/recovery-drill.js --dump <ruta.dump> [--storage <carpeta de PDF>] [--key-env-file <archivo>]
//   node scripts/recovery-drill.js --package <respaldo cifrado> --keys <archivo.dpapi> [--app-check]
//
// Con --package se recuperan las claves (DPAPI), se descifra en el área temporal y se limpia al final.
// --app-check arranca además la aplicación sobre la copia restaurada (cuentas sintéticas).
// --key-env-file es opcional y lo decide quien custodia la clave: comprueba que los campos cifrados
// restaurados se pueden descifrar. Nunca imprime valores, claves ni contenido.
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync, spawnSync } = require('node:child_process');
const { parseArgs } = require('node:util');

const {
  MARKER_FILE,
  checkEncrypted,
  checkFiles,
  countCopyRows,
  recoveryBase,
  removeRunDirectory,
  sha256,
  sourceFromListing,
  succeeded,
} = require('./recovery-guards');
const { readPackage, unprotectKeys } = require('./recovery-package');
const { appCheck } = require('./recovery-app-check');

const backendDir = path.resolve(__dirname, '..');

const childEnv = (extra = {}) => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^PG/i.test(name))),
  ...extra,
});
const secret = () => crypto.randomBytes(24).toString('base64url');

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => (port === 5432 ? reject(new Error('Puerto no admitido')) : resolve(port)));
    });
  });
}

async function drill({ dump, storage, keyEnvFile, pgBin, keys, withApp }) {
  const { Client } = require('pg');
  const bin = (name) => path.join(pgBin, process.platform === 'win32' ? `${name}.exe` : name);
  const base = recoveryBase();
  const runId = `${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}-${crypto.randomBytes(3).toString('hex')}`;
  const runDir = path.join(base, runId);
  const dataDir = path.join(runDir, 'pgdata');
  const marker = `seguria:recovery:${runId}`;
  const report = { simulacro: runId, respaldo: path.basename(path.dirname(dump)) + '/' + path.basename(dump) };
  const times = {};
  const timed = async (label, action) => {
    const start = process.hrtime.bigint();
    const value = await action();
    times[label] = Number((process.hrtime.bigint() - start) / 1_000_000n) / 1000;
    return value;
  };
  const clients = [];
  let started = false;

  // Con Ctrl+C fallan los procesos hijos y se ejecuta igualmente la limpieza.
  const ignoreInterrupt = () => {};
  process.on('SIGINT', ignoreInterrupt);
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(runDir, MARKER_FILE), runId);
  try {
    // 1. Integridad del respaldo antes de crear nada.
    const listing = await timed('lectura_del_respaldo', () =>
      execFileSync(bin('pg_restore'), ['--list', dump], { encoding: 'utf8' }),
    );
    const source = sourceFromListing(listing);
    report.origen = source.database;
    report.sha256 = sha256(dump);
    report.bytes = fs.statSync(dump).size;

    // 2. Clúster desechable: solo loopback, SCRAM y contraseñas efímeras.
    const port = await freePort();
    const adminPassword = secret();
    const passwords = { [source.migrator]: secret(), [source.app]: secret() };
    const passwordFile = path.join(runDir, 'pw');
    fs.writeFileSync(passwordFile, adminPassword, { mode: 0o600 });
    await timed('crear_cluster', () => {
      execFileSync(
        bin('initdb'),
        [
          '-D',
          dataDir,
          '-U',
          'recovery_admin',
          '--auth=scram-sha-256',
          `--pwfile=${passwordFile}`,
          '-E',
          'UTF8',
          '--locale=C',
        ],
        { stdio: 'ignore', env: childEnv() },
      );
      fs.rmSync(passwordFile);
      // stdio ignorado: en Windows el servidor heredaría las tuberías y la llamada no terminaría.
      execFileSync(
        bin('pg_ctl'),
        [
          'start',
          '-w',
          '-D',
          dataDir,
          '-l',
          path.join(runDir, 'postgres.log'),
          '-o',
          `-p ${port} -c listen_addresses=127.0.0.1`,
        ],
        { stdio: 'ignore', env: childEnv() },
      );
      started = true;
    });

    const connect = async (database, user, password) => {
      const client = new Client({ host: '127.0.0.1', port, database, user, password });
      await client.connect();
      clients.push(client);
      return client;
    };
    const admin = await connect('postgres', 'recovery_admin', adminPassword);
    const { rows: identity } = await admin.query('SHOW data_directory');
    if (path.resolve(identity[0].data_directory) !== path.resolve(dataDir)) {
      throw new Error('El servidor conectado no es el clúster del simulacro');
    }
    for (const role of [source.migrator, source.app]) {
      await admin.query(
        `CREATE ROLE ${role} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS PASSWORD '${passwords[role]}'`,
      );
    }
    await admin.query("CREATE DATABASE seguria_recovery ENCODING 'UTF8' TEMPLATE template0");
    await admin.query(`COMMENT ON DATABASE seguria_recovery IS '${marker}'`);
    await admin.query('REVOKE ALL ON DATABASE seguria_recovery FROM PUBLIC');
    await admin.query(`GRANT CONNECT, CREATE ON DATABASE seguria_recovery TO ${source.migrator}`);
    await admin.query(`GRANT CONNECT ON DATABASE seguria_recovery TO ${source.app}`);

    // 3. Restauración atómica.
    const pgEnv = childEnv({ PGPASSWORD: adminPassword });
    await timed('restaurar', () => {
      const result = spawnSync(
        bin('pg_restore'),
        [
          '-h',
          '127.0.0.1',
          '-p',
          String(port),
          '-U',
          'recovery_admin',
          '-d',
          'seguria_recovery',
          '--exit-on-error',
          '--single-transaction',
          dump,
        ],
        { env: pgEnv, encoding: 'utf8' },
      );
      if (result.status !== 0) throw new Error(`pg_restore falló: ${result.stderr.slice(0, 600)}`);
    });

    // 4. Comprobaciones.
    const db = await connect('seguria_recovery', 'recovery_admin', adminPassword);
    const one = async (sql) => (await db.query(sql)).rows[0];
    await timed('verificar', async () => {
      const identified = await one(
        "SELECT shobj_description((SELECT oid FROM pg_database WHERE datname = current_database()), 'pg_database') AS m",
      );
      if (identified.m !== marker) throw new Error('Marcador de identidad incorrecto');

      const expected = countCopyRows(
        execFileSync(bin('pg_restore'), ['--data-only', '-f', '-', dump], {
          encoding: 'utf8',
          maxBuffer: 512 * 2 ** 20,
        }),
      );
      const differences = [];
      let rows = 0;
      for (const [table, count] of Object.entries(expected)) {
        const name = table
          .split('.')
          .map((part) => `"${part}"`)
          .join('.');
        const { n } = await one(`SELECT count(*)::int AS n FROM ${name}`);
        rows += n;
        if (n !== count) differences.push({ table, respaldo: count, restaurado: n });
      }
      report.datos = { tablasConDatos: Object.keys(expected).length, filas: rows, diferencias: differences };
      report.esquema = await one(`SELECT
        (SELECT count(*)::int FROM pg_tables WHERE schemaname = 'public') AS tablas,
        (SELECT count(*)::int FROM pg_constraint k JOIN pg_namespace n ON n.oid = k.connamespace
          WHERE n.nspname = 'public') AS restricciones,
        (SELECT count(*)::int FROM pg_constraint k JOIN pg_namespace n ON n.oid = k.connamespace
          WHERE n.nspname = 'public' AND k.contype = 'f') AS claves_foraneas,
        (SELECT count(*)::int FROM pg_constraint WHERE NOT convalidated) AS sin_validar,
        (SELECT count(*)::int FROM pg_index WHERE NOT indisvalid) AS indices_invalidos,
        (SELECT count(*)::int FROM pg_trigger WHERE NOT tgisinternal) AS disparadores`);
      const applied = (await db.query('SELECT name FROM seguria_meta."SequelizeMeta" ORDER BY name')).rows.map(
        (row) => row.name,
      );
      const available = fs.readdirSync(path.join(backendDir, 'src/database/migrations')).sort();
      report.migraciones = {
        restauradas: applied.length,
        disponibles: available.length,
        historialCoherente: applied.every((name, index) => name === available[index]),
      };
    });

    // 5. Llevar la copia restaurada al esquema vigente con el migrador (no superusuario).
    const config = path.join(runDir, 'sequelize.js');
    fs.writeFileSync(
      config,
      `module.exports = { recovery: { username: '${source.migrator}', password: process.env.RECOVERY_PASSWORD,
  database: 'seguria_recovery', host: '127.0.0.1', port: ${port}, dialect: 'postgres', logging: false,
  migrationStorageTableSchema: 'seguria_meta' } };\n`,
    );
    await timed('migrar_a_la_version_actual', () => {
      const result = spawnSync(
        process.execPath,
        [require.resolve('sequelize-cli/lib/sequelize'), 'db:migrate', '--config', config, '--env', 'recovery'],
        { cwd: backendDir, env: childEnv({ RECOVERY_PASSWORD: passwords[source.migrator] }), encoding: 'utf8' },
      );
      if (result.status !== 0) throw new Error(`Migración falló: ${`${result.stdout}${result.stderr}`.slice(-600)}`);
    });
    report.migraciones.trasActualizar = (await one('SELECT count(*)::int AS n FROM seguria_meta."SequelizeMeta"')).n;
    report.relaciones = await one(`SELECT
      (SELECT count(*)::int FROM users) AS usuarios,
      (SELECT count(*)::int FROM user_roles) AS asignaciones,
      (SELECT count(*)::int FROM users u LEFT JOIN user_roles r ON r.user_id = u.id AND r.role_code = u.role
        WHERE r.user_id IS NULL) AS usuarios_sin_rol_coherente,
      (SELECT count(*)::int FROM organizations) AS organizaciones,
      (SELECT count(*)::int FROM policies) AS polizas,
      (SELECT count(*)::int FROM documents) AS documentos`);

    // 6. Mínimo privilegio con el rol de la aplicación restaurado.
    const app = await connect('seguria_recovery', source.app, passwords[source.app]);
    const denied = async (sql, codes = ['42501']) => {
      await app.query('BEGIN');
      try {
        await app.query(sql);
        return false;
      } catch (error) {
        return codes.includes(error.code);
      } finally {
        await app.query('ROLLBACK');
      }
    };
    report.privilegios = {
      auditoriaSinBorrado: await denied('DELETE FROM audit_logs'),
      catalogoDeRolesProtegido: await denied('DELETE FROM roles'),
      // Alta directa: no depende de que la base restaurada tenga usuarios.
      sinAscensoAAdministrador: await denied(
        "INSERT INTO users (email, full_name, password_hash, role, status, email_verified_at) VALUES ('sonda@recovery.example.test', 'Sonda', 'x', 'platform_admin', 'active', now())",
        ['SG002'],
      ),
      sinAccesoAlHistorial: await denied('SELECT * FROM seguria_meta."SequelizeMeta"'),
    };

    // 7. Componentes fuera de PostgreSQL.
    report.archivos = storage
      ? await timed('copiar_y_verificar_archivos', async () =>
          checkFiles(
            (await db.query('SELECT storage_key, sha256, size_bytes FROM documents')).rows,
            storage,
            path.join(runDir, 'storage'),
          ),
        )
      : 'no evaluados (sin --storage)';
    report.cifrado = await checkEncrypted(db, keyEnvFile, keys?.POLICY_NUMBER_ENCRYPTION_KEY);

    // 8. La aplicación sobre la copia restaurada.
    if (withApp) {
      report.aplicacion = await timed('arrancar_y_probar_la_aplicacion', async () =>
        appCheck({
          db,
          dbPort: port,
          appUser: source.app,
          appPassword: passwords[source.app],
          port: await freePort(),
          storageDir: path.join(runDir, 'storage'),
          keys,
        }),
      );
    }
  } finally {
    for (const client of clients) await client.end().catch(() => {});
    if (started || fs.existsSync(path.join(dataDir, 'postmaster.pid'))) {
      spawnSync(bin('pg_ctl'), ['stop', '-w', '-m', 'fast', '-D', dataDir], { stdio: 'ignore' });
    }
    process.off('SIGINT', ignoreInterrupt);
    const running = fs.existsSync(path.join(dataDir, 'postmaster.pid'));
    if (!running) removeRunDirectory(base, runDir);
    report.limpieza = { servidorDetenido: !running, carpetaEliminada: !fs.existsSync(runDir) };
    report.segundos = times;
    if (!report.limpieza.carpetaEliminada) console.error(`Revisar manualmente: ${runDir}`);
  }
  return report;
}

/** Recupera las claves, descifra el paquete en una carpeta temporal marcada y siempre la borra. */
async function drillPackage({ packageDir, keysFile, pgBin, withApp }) {
  const base = recoveryBase();
  const staging = path.join(base, `paquete-${crypto.randomBytes(6).toString('hex')}`);
  const start = Date.now();
  fs.mkdirSync(base, { recursive: true });
  const leftovers = fs.readdirSync(base).filter((name) => name.startsWith('paquete-'));
  if (leftovers.length) console.error(`Quedan carpetas descifradas anteriores en ${base}: ${leftovers.join(', ')}`);
  // Ctrl+C o el cierre de la consola no deben saltarse el borrado de lo descifrado.
  const signals = ['SIGINT', 'SIGBREAK', 'SIGHUP', 'SIGTERM'];
  const ignore = () => {};
  for (const signal of signals) process.on(signal, ignore);
  fs.mkdirSync(staging, { recursive: true });
  fs.writeFileSync(path.join(staging, MARKER_FILE), path.basename(staging));
  try {
    const keys = unprotectKeys(keysFile);
    const manifest = readPackage(packageDir, Buffer.from(keys.dataKey, 'base64url'), staging);
    const opened = (Date.now() - start) / 1000;
    const report = await drill({
      dump: path.join(staging, 'seguria_manual.dump'),
      storage: path.join(staging, 'storage'),
      pgBin,
      keys,
      withApp,
    });
    report.respaldo = path.basename(packageDir);
    report.paquete = {
      entradas: manifest.length,
      sumasCorrectas: true,
      claveN8nRecuperada: Boolean(keys.n8nEncryptionKey),
    };
    report.segundos = { recuperar_claves_y_descifrar: opened, ...report.segundos, total: (Date.now() - start) / 1000 };
    return report;
  } finally {
    removeRunDirectory(base, staging);
    for (const signal of signals) process.off(signal, ignore);
  }
}

if (require.main === module) {
  const { values } = parseArgs({
    options: {
      dump: { type: 'string' },
      storage: { type: 'string' },
      'key-env-file': { type: 'string' },
      package: { type: 'string' },
      keys: { type: 'string' },
      'app-check': { type: 'boolean', default: false },
      'pg-bin': { type: 'string', default: 'C:\\Program Files\\PostgreSQL\\17\\bin' },
    },
  });
  const fromPackage = Boolean(values.package && values.keys);
  if ((!values.dump && !fromPackage) || (values['app-check'] && !fromPackage)) {
    console.error('Uso: recovery-drill.js --dump <ruta.dump> | --package <dir> --keys <archivo> [--app-check]');
    process.exit(1);
  }
  const run = fromPackage
    ? drillPackage({
        packageDir: path.resolve(values.package),
        keysFile: path.resolve(values.keys),
        pgBin: values['pg-bin'],
        withApp: values['app-check'],
      })
    : drill({
        dump: path.resolve(values.dump),
        storage: values.storage && path.resolve(values.storage),
        keyEnvFile: values['key-env-file'],
        pgBin: values['pg-bin'],
      });
  run
    .then((report) => {
      console.log(
        JSON.stringify({ ...report, resultado: succeeded(report) ? 'APROBADO' : 'CON DIFERENCIAS' }, null, 1),
      );
      process.exitCode = succeeded(report) ? 0 : 1;
    })
    .catch((error) => {
      console.error(`Simulacro interrumpido: ${error.message}`);
      process.exitCode = 1;
    });
}
