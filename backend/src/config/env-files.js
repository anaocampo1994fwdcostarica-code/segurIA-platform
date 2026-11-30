// Carga ESTRICTA de archivos .env para pruebas (ADR 0016).
// process.loadEnvFile() no sobrescribe variables ya existentes: una variable heredada
// del proceso padre (p. ej. DB_NAME=seguria_dev en la terminal) ganaría en silencio.
// Aquí se aborta (mostrando solo NOMBRES, nunca valores) si:
//   - una variable heredada contradice al archivo (conflicts), o
//   - existe una variable heredada con un prefijo reservado (DB_, PG…) que los archivos
//     NO definen (unexpected): por ejemplo DB_MIGRATOR_PASSWORD o PGPASSWORD de la terminal.
const fs = require('node:fs');
const path = require('node:path');
const { parseEnv } = require('node:util');

const RESERVED_PREFIXES = ['DB_', 'PG'];

/**
 * @param {string} baseDir carpeta que contiene los archivos
 * @param {string[]} files nombres de archivo, en orden
 * @param {NodeJS.ProcessEnv} [target] entorno destino (por defecto process.env)
 * @returns {{ loaded: string[], conflicts: string[], unexpected: string[], missing: string[] }}
 */
function loadEnvFilesStrict(baseDir, files, target = process.env) {
  const values = {};
  const missing = [];
  for (const file of files) {
    const filePath = path.join(baseDir, file);
    if (!fs.existsSync(filePath)) {
      missing.push(file);
      continue;
    }
    Object.assign(values, parseEnv(fs.readFileSync(filePath, 'utf8')));
  }

  const conflicts = Object.keys(values).filter((name) => target[name] !== undefined && target[name] !== values[name]);
  const unexpected = Object.keys(target).filter(
    (name) => !(name in values) && RESERVED_PREFIXES.some((prefix) => name.startsWith(prefix)),
  );
  if (missing.length === 0 && conflicts.length === 0 && unexpected.length === 0) Object.assign(target, values);
  return { loaded: Object.keys(values), conflicts, unexpected, missing };
}

module.exports = { loadEnvFilesStrict, RESERVED_PREFIXES };
