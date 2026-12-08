// RNF-14: simulacro de restauración en un clúster PostgreSQL DESECHABLE (initdb), con puerto propio y
// credenciales efímeras en memoria. No se conecta a ningún servidor existente: no puede tocar
// seguria_dev, seguria_manual, seguria_test ni Supabase. Solo admite respaldos de datos sintéticos.
//
// Uso (desde backend/):
//   node scripts/recovery-drill.js --dump <ruta.dump> [--storage <carpeta de PDF>] [--key-env-file <archivo>]
//
// --key-env-file es opcional y lo decide quien custodia la clave: comprueba que los campos cifrados
// restaurados se pueden descifrar. Nunca imprime valores, claves ni contenido.
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync, spawnSync } = require('node:child_process');
const { parseArgs, parseEnv } = require('node:util');

const backendDir = path.resolve(__dirname, '..');
const MARKER_FILE = '.seguria-recovery';
const SOURCES = {
  seguria_manual: { migrator: 'seguria_manual_migrator', app: 'seguria_manual_app' },
  seguria_dev: { migrator: 'seguria_migrator', app: 'seguria_app' },
};

const childEnv = (extra = {}) => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^PG/i.test(name))),
  ...extra,
});
const secret = () => crypto.randomBytes(24).toString('base64url');
const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const inside = (parent, child) => {
  const relative = path.relative(parent, child);
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
};

/** El área temporal debe quedar fuera del repositorio y de carpetas sincronizadas. */
function recoveryBase(env = process.env) {
  if (!env.LOCALAPPDATA) throw new Error('Falta LOCALAPPDATA');
  const base = path.resolve(env.LOCALAPPDATA, 'SegurIA', 'recovery');
  const repository = path.resolve(backendDir, '..');
  if (inside(repository, base) || /onedrive/i.test(base)) {
    throw new Error('El área de recuperación no puede estar en el repositorio ni en OneDrive');
  }
  return base;
}

/** Solo se borra una carpeta creada por este simulacro: hija directa del área y con marcador. */
function removeRunDirectory(base, runDir) {
  const target = path.resolve(runDir);
  if (path.dirname(target) !== path.resolve(base) || !fs.existsSync(path.join(target, MARKER_FILE))) {
    throw new Error('Se rechaza borrar una carpeta que no es de este simulacro');
  }
  fs.rmSync(target, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
}

/** Origen declarado en la cabecera de `pg_restore --list`; solo bases locales sintéticas. */
function sourceFromListing(listing) {
  const name = /^;\s+dbname:\s+(\S+)\s*$/m.exec(listing)?.[1];
  if (!Object.hasOwn(SOURCES, name ?? '')) throw new Error('El respaldo no es de una base sintética admitida');
  return { database: name, ...SOURCES[name] };
}

/** Filas por tabla según los bloques COPY del propio respaldo. */
function countCopyRows(sql) {
  const counts = {};
  let table = null;
  for (const line of sql.split(/\r?\n/)) {
    if (table === null) {
      const match = /^COPY (\S+) .*FROM stdin;$/.exec(line);
      if (match) {
        table = match[1].replaceAll('"', '');
        counts[table] = 0;
      }
    } else if (line === '\\.') table = null;
    else counts[table] += 1;
  }
  return counts;
}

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

function checkFiles(documents, storageDir, copyDir) {
  fs.mkdirSync(copyDir, { recursive: true });
  const result = { registrados: documents.length, correctos: 0, ausentes: 0, alterados: 0, sinRegistro: 0 };
  const known = new Set(documents.map((row) => row.storage_key));
  for (const name of fs.readdirSync(storageDir)) {
    fs.copyFileSync(path.join(storageDir, name), path.join(copyDir, name));
    if (!known.has(name)) result.sinRegistro += 1;
  }
  for (const row of documents) {
    const file = path.join(copyDir, path.basename(row.storage_key));
    if (!fs.existsSync(file)) result.ausentes += 1;
    else if (sha256(file) !== row.sha256 || fs.statSync(file).size !== Number(row.size_bytes)) result.alterados += 1;
    else result.correctos += 1;
  }
  return result;
}

async function checkEncrypted(client, keyEnvFile) {
  const columns = [
    ['policies', 'policy_number_encrypted'],
    ['ai_interactions', 'result_encrypted'],
    ['chat_messages', 'content_encrypted'],
  ];
  const values = [];
  for (const [table, column] of columns) {
    const { rows } = await client.query(`SELECT ${column} AS value FROM ${table} WHERE ${column} IS NOT NULL`);
    values.push({ campo: `${table}.${column}`, filas: rows.map((row) => row.value) });
  }
  const summary = values.map(({ campo, filas }) => ({ campo, cifrados: filas.length }));
  if (!keyEnvFile) return { descifrado: 'no verificado (sin --key-env-file)', campos: summary };

  const master = parseEnv(fs.readFileSync(keyEnvFile, 'utf8')).POLICY_NUMBER_ENCRYPTION_KEY;
  if (!master) throw new Error('El archivo indicado no define POLICY_NUMBER_ENCRYPTION_KEY');
  const policyKey = Buffer.from(master, 'base64url');
  const aiKey = Buffer.from(crypto.hkdfSync('sha256', policyKey, Buffer.alloc(0), 'seguria:ai-data:v1', 32));
  const decrypts = (payload, key) => {
    try {
      const [, iv, tag, data] = payload.split('.').map((part, i) => (i ? Buffer.from(part, 'base64url') : part));
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
      decipher.setAuthTag(tag);
      decipher.update(data);
      decipher.final();
      return true;
    } catch {
      return false;
    }
  };
  values.forEach(({ campo, filas }, index) => {
    const key = campo.startsWith('policies.') ? policyKey : aiKey;
    summary[index].descifrados = filas.filter((value) => decrypts(value, key)).length;
  });
  return { descifrado: 'verificado', campos: summary };
}

async function drill({ dump, storage, keyEnvFile, pgBin }) {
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
    report.cifrado = await checkEncrypted(db, keyEnvFile);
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

function succeeded(report) {
  return (
    report.datos?.diferencias.length === 0 &&
    report.esquema?.sin_validar === 0 &&
    report.esquema?.indices_invalidos === 0 &&
    report.migraciones?.historialCoherente === true &&
    report.migraciones?.trasActualizar === report.migraciones?.disponibles &&
    report.relaciones?.usuarios_sin_rol_coherente === 0 &&
    Object.values(report.privilegios ?? { ninguno: false }).every(Boolean) &&
    report.limpieza.carpetaEliminada &&
    (typeof report.archivos !== 'object' || (report.archivos.ausentes === 0 && report.archivos.alterados === 0)) &&
    (report.cifrado?.descifrado !== 'verificado' ||
      report.cifrado.campos.every((field) => field.descifrados === field.cifrados))
  );
}

if (require.main === module) {
  const { values } = parseArgs({
    options: {
      dump: { type: 'string' },
      storage: { type: 'string' },
      'key-env-file': { type: 'string' },
      'pg-bin': { type: 'string', default: 'C:\\Program Files\\PostgreSQL\\17\\bin' },
    },
  });
  if (!values.dump) {
    console.error('Uso: node scripts/recovery-drill.js --dump <ruta.dump> [--storage <carpeta>]');
    process.exit(1);
  }
  drill({
    dump: path.resolve(values.dump),
    storage: values.storage && path.resolve(values.storage),
    keyEnvFile: values['key-env-file'],
    pgBin: values['pg-bin'],
  })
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

module.exports = { checkFiles, countCopyRows, recoveryBase, removeRunDirectory, sourceFromListing, succeeded };
