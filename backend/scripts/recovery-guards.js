// RNF-14: guardas y comprobaciones del simulacro de restauración, sin PostgreSQL, para probarlas de
// forma aislada. La orquestación está en recovery-drill.js.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { parseEnv } = require('node:util');

const backendDir = path.resolve(__dirname, '..');
const MARKER_FILE = '.seguria-recovery';
const SOURCES = {
  seguria_manual: { migrator: 'seguria_manual_migrator', app: 'seguria_manual_app' },
  seguria_dev: { migrator: 'seguria_migrator', app: 'seguria_app' },
};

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

async function checkEncrypted(client, keyEnvFile, recoveredKey) {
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
  if (!keyEnvFile && !recoveredKey) return { descifrado: 'no verificado (sin --key-env-file)', campos: summary };

  const master = recoveredKey ?? parseEnv(fs.readFileSync(keyEnvFile, 'utf8')).POLICY_NUMBER_ENCRYPTION_KEY;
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
    (report.aplicacion === undefined || report.aplicacion.correcta === true) &&
    // Desde un paquete se recuperan las claves: el descifrado es obligatorio.
    (report.paquete === undefined || report.cifrado?.descifrado === 'verificado') &&
    (typeof report.archivos !== 'object' || (report.archivos.ausentes === 0 && report.archivos.alterados === 0)) &&
    (report.cifrado?.descifrado !== 'verificado' ||
      report.cifrado.campos.every((field) => field.descifrados === field.cifrados))
  );
}

module.exports = {
  MARKER_FILE,
  checkEncrypted,
  checkFiles,
  countCopyRows,
  recoveryBase,
  removeRunDirectory,
  sha256,
  sourceFromListing,
  succeeded,
};
