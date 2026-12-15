// RNF-14: arranca la aplicación sobre la copia restaurada y comprueba por HTTP la autenticación de
// las cuentas sintéticas, la descarga íntegra de los PDF y el descifrado. No imprime contenido.
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const { encryptPolicyNumber } = require('../src/shared/crypto/policy-number-crypto');

const backendDir = path.resolve(__dirname, '..');
const SYSTEM_VARIABLES = ['PATH', 'Path', 'SystemRoot', 'TEMP', 'TMP', 'LOCALAPPDATA', 'USERPROFILE'];
const secret = () => crypto.randomBytes(32).toString('base64url');

function syntheticPasswords() {
  const result = spawnSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-File', path.join(__dirname, 'manual-fixture-credentials.ps1'), 'read'],
    { encoding: 'utf8', windowsHide: true },
  );
  if (result.status !== 0) throw new Error('No se pudieron leer las credenciales sintéticas');
  return JSON.parse(result.stdout);
}

async function appCheck({ db, dbPort, appUser, appPassword, port, storageDir, keys }) {
  const base = `http://127.0.0.1:${port}`;
  const origin = 'http://localhost:5173';
  // Entorno construido desde cero: nada se hereda de la terminal ni de archivos .env.
  const env = {
    ...Object.fromEntries(SYSTEM_VARIABLES.filter((n) => process.env[n]).map((n) => [n, process.env[n]])),
    NODE_ENV: 'development',
    APP_ENV: 'development',
    HOST: '127.0.0.1',
    PORT: String(port),
    DB_HOST: '127.0.0.1',
    DB_PORT: String(dbPort),
    DB_NAME: 'seguria_recovery',
    DB_APP_USER: appUser,
    DB_APP_PASSWORD: appPassword,
    JWT_ACCESS_SECRET: secret(),
    CSRF_SECRET: secret(),
    JWT_ISSUER: 'seguria-recovery',
    JWT_AUDIENCE: 'seguria-recovery',
    COOKIE_SECURE: 'false',
    CORS_ALLOWED_ORIGINS: origin,
    POLICY_NUMBER_ENCRYPTION_KEY: keys.POLICY_NUMBER_ENCRYPTION_KEY,
    POLICY_NUMBER_HMAC_KEY: keys.POLICY_NUMBER_HMAC_KEY,
    DOCUMENT_STORAGE_PATH: storageDir,
    EMAIL_PROVIDER: 'disabled',
    LLM_PROVIDER: 'disabled',
  };
  const server = spawn(process.execPath, ['src/index.js'], {
    cwd: backendDir,
    env,
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let errors = '';
  server.stderr.on('data', (chunk) => (errors += chunk));
  const exited = new Promise((resolve) => server.once('exit', resolve));
  const report = {
    sesiones: 0,
    pdfEsperados: 0,
    pdfIntegros: 0,
    polizasEsperadas: 0,
    polizas: 0,
    polizasDescifradas: 0,
    mensajes: 0,
  };
  try {
    const deadline = Date.now() + 30_000;
    for (;;) {
      const ready = await fetch(`${base}/api/ready`).then(
        (r) => r.ok,
        () => false,
      );
      if (ready) break;
      if (server.exitCode !== null || Date.now() > deadline)
        throw new Error(`La aplicación no arrancó. ${errors.slice(0, 400)}`);
      await new Promise((resolve) => setTimeout(resolve, 250));
    }

    const passwords = syntheticPasswords();
    for (const [email, password] of Object.entries(passwords)) {
      const login = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin },
        body: JSON.stringify({ email, password }),
      });
      if (!login.ok) continue;
      const { accessToken } = await login.json();
      const get = async (route) => {
        const response = await fetch(base + route, { headers: { authorization: `Bearer ${accessToken}` } });
        if (!response.ok) throw new Error(`${route.replace(/[0-9a-f-]{36}/g, ':id')} respondió ${response.status}`);
        return response;
      };
      const { user } = await (await get('/api/auth/me')).json();
      report.sesiones += 1;
      if (user.role === 'platform_admin') {
        await get('/api/admin/audit-logs');
        continue;
      }

      const { rows } = await db.query(
        `SELECT d.id, d.sha256 FROM documents d JOIN users u ON u.id = d.owner_user_id WHERE u.email = $1`,
        [email],
      );
      const { documents } = await (await get('/api/documents')).json();
      const listed = new Set(documents.map((document) => document.id));
      // Todo lo registrado en la base debe aparecer y descargarse íntegro.
      report.pdfEsperados += rows.length;
      for (const row of rows.filter(({ id }) => listed.has(id))) {
        const bytes = Buffer.from(await (await get(`/api/documents/${row.id}/content`)).arrayBuffer());
        if (crypto.createHash('sha256').update(bytes).digest('hex') === row.sha256) report.pdfIntegros += 1;
      }
      if (user.role !== 'insured') continue;

      const { policies } = await (await get('/api/policies')).json();
      const owned = await db.query(
        'SELECT count(*)::int AS n FROM policies p JOIN users u ON u.id = p.owner_user_id WHERE u.email = $1',
        [email],
      );
      report.polizasEsperadas += owned.rows[0].n;
      for (const { id } of policies) {
        const { policy } = await (await get(`/api/policies/${id}`)).json();
        const stored = await db.query('SELECT policy_number_hash FROM policies WHERE id = $1', [id]);
        report.polizas += 1;
        // Descifrado (clave AES) y coincidencia del HMAC (clave de búsqueda).
        if (encryptPolicyNumber(policy.policyNumber, env).hash === stored.rows[0].policy_number_hash) {
          report.polizasDescifradas += 1;
        }
      }
      const { conversations } = await (await get('/api/ai/conversations')).json();
      for (const { id } of conversations) {
        const { conversation } = await (await get(`/api/ai/conversations/${id}`)).json();
        report.mensajes += conversation.messages.length;
      }
    }
    report.cuentas = Object.keys(passwords).length;
  } finally {
    server.kill();
    await exited;
  }
  report.correcta =
    report.sesiones === report.cuentas &&
    report.pdfEsperados > 0 &&
    report.pdfIntegros === report.pdfEsperados &&
    report.polizas > 0 &&
    report.polizas === report.polizasEsperadas &&
    report.polizasDescifradas === report.polizas;
  return report;
}

module.exports = { appCheck };
