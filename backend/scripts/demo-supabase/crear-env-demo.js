// Crea backend/.env.demo y backend/.env.demo.migrations (ignorados por Git) desde sus plantillas, con
// contraseñas y secretos CSPRNG. No imprime ningún secreto y no sobrescribe archivos existentes.
// Uso: node crear-env-demo.js --backend <carpeta> --project-ref <ref> --pooler-host <host> --ca-file <ruta CA>
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { generateSecret } = require('./scram');
const { parseArgs } = require('./generar-sql-contrasenas');

const REF = /^[a-z]{20}$/;
const POOLER = /^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/;

function setVar(lines, name, value) {
  const matches = lines.filter((l) => l.startsWith(`${name}=`));
  if (matches.length !== 1) throw new Error(`Variable ${name} no encontrada exactamente una vez en la plantilla.`);
  return lines.map((l) => (l.startsWith(`${name}=`) ? `${name}=${value}` : l));
}

function render(template, values) {
  const lines = template.split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();
  return `${Object.entries(values)
    .reduce((acc, [name, value]) => setVar(acc, name, value), lines)
    .join('\n')}\n`;
}

function createDemoEnvFiles({ backend, projectRef, poolerHost, caFile, secret = generateSecret }) {
  if (!REF.test(projectRef ?? '')) throw new Error('project-ref inválido (20 letras minúsculas).');
  if (!POOLER.test(poolerHost ?? '')) throw new Error('pooler-host inválido (aws-<n>-<region>.pooler.supabase.com).');
  if (!caFile || !path.isAbsolute(caFile) || !fs.existsSync(caFile)) {
    throw new Error('ca-file debe ser una ruta absoluta existente.');
  }
  const [appTarget, migratorTarget] = ['.env.demo', '.env.demo.migrations'].map((f) => path.join(backend, f));
  const appPassword = secret(32);
  const migratorPassword = secret(32);
  if (appPassword === migratorPassword) throw new Error('Colisión improbable; vuelva a ejecutar.');
  const common = { SUPABASE_PROJECT_REF: projectRef, DB_HOST: poolerHost, DB_SSL_CA_FILE: caFile };
  const app = render(fs.readFileSync(path.join(backend, '.env.demo.example'), 'utf8'), {
    ...common,
    DB_APP_USER: `seguria_demo_app.${projectRef}`,
    DB_APP_PASSWORD: appPassword,
    JWT_ACCESS_SECRET: secret(48),
    CSRF_SECRET: secret(48),
  });
  const migrator = render(fs.readFileSync(path.join(backend, '.env.demo.migrations.example'), 'utf8'), {
    ...common,
    DB_MIGRATOR_USER: `seguria_demo_migrator.${projectRef}`,
    DB_MIGRATOR_PASSWORD: migratorPassword,
  });
  // `wx`: nunca sobrescribe. Si el segundo falla (p. ej. ya existe), se retira el primero para no dejar un
  // par inconsistente.
  fs.writeFileSync(appTarget, app, { mode: 0o600, flag: 'wx' });
  try {
    fs.writeFileSync(migratorTarget, migrator, { mode: 0o600, flag: 'wx' });
  } catch (error) {
    fs.unlinkSync(appTarget);
    throw error;
  }
  return [appTarget, migratorTarget];
}

function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  createDemoEnvFiles({
    backend: args.backend,
    projectRef: args['project-ref'],
    poolerHost: args['pooler-host'],
    caFile: args['ca-file'],
  });
  console.log('Creados .env.demo y .env.demo.migrations (valores secretos generados, no mostrados).');
}

/* istanbul ignore next -- punto de entrada del proceso */
if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { createDemoEnvFiles, render, setVar };
