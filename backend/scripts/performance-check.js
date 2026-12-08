// RNF-05: p95 de consultas y altas habituales con 10 usuarios concurrentes. Medición LOCAL contra
// seguria_test, con datos sintéticos y sin proveedores externos: no es extrapolable a producción.
// Uso (desde backend/): node scripts/performance-check.js [iteraciones]
const path = require('node:path');
const os = require('node:os');
const { performance } = require('node:perf_hooks');
const { loadEnvFilesStrict } = require('../src/config/env-files');

const USERS = 10;
const LIMIT_MS = 2000;
const DOMAIN = '@rendimiento.example.test';
const PASSWORD = 'Frase sintética de rendimiento 2026';
const iterations = Math.min(Number.parseInt(process.argv[2] ?? '20', 10) || 20, 200);

const percentile = (sorted, p) => sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];

async function main() {
  const loaded = loadEnvFilesStrict(path.resolve(__dirname, '..'), ['.env.test']);
  if (loaded.missing.length || loaded.conflicts.length || loaded.unexpected.length)
    throw new Error('Entorno de pruebas no disponible');
  // Solo en este proceso: el límite por IP falsearía el p95 con respuestas 429 rápidas.
  Object.assign(process.env, { RATE_LIMIT_MAX: '10000', LLM_PROVIDER: 'disabled', EMAIL_PROVIDER: 'disabled' });

  const app = require('../src/app');
  const env = require('../src/config/env');
  const models = require('../src/database/models');
  const { IDENTITY_SQL, checkTestIdentity } = require('../src/config/environment-guard');
  const { hashPassword } = require('../src/modules/identity-access/password.service');

  const [[identity]] = await models.sequelize.query(IDENTITY_SQL);
  const problems = checkTestIdentity(identity, 'app');
  if (problems.length) throw new Error(`Solo se mide contra seguria_test: ${problems.join('; ')}`);

  const clear = async () => {
    const { Op } = require('sequelize');
    const users = await models.User.findAll({ where: { email: { [Op.endsWith]: DOMAIN } }, attributes: ['id'] });
    const ids = users.map((user) => user.id);
    if (!ids.length) return;
    const sessions = await models.AuthSession.findAll({ where: { userId: ids }, attributes: ['id'] });
    await models.RefreshToken.destroy({ where: { sessionId: sessions.map((s) => s.id) } });
    await models.AuthSession.destroy({ where: { userId: ids } });
    await models.PersonalExpense.destroy({ where: { userId: ids } });
    await models.User.destroy({ where: { id: ids } });
  };

  let server;
  try {
    await clear();
    const passwordHash = await hashPassword(PASSWORD);
    for (let i = 0; i < USERS; i += 1)
      await models.User.create({
        fullName: `Persona Sintética ${i}`,
        email: `u${i}${DOMAIN}`,
        passwordHash,
        role: 'insured',
        status: 'active',
        emailVerifiedAt: new Date(),
      });
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const origin = require('../src/config/security').CORS_ALLOWED_ORIGINS[0];

    const tokens = [];
    for (let i = 0; i < USERS; i += 1) {
      const response = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: origin },
        body: JSON.stringify({ email: `u${i}${DOMAIN}`, password: PASSWORD }),
      });
      if (!response.ok) throw new Error(`Inicio de sesión ${response.status}`);
      tokens.push((await response.json()).accessToken);
    }

    const OPERATIONS = [
      ['GET /api/dashboard', 'GET', '/api/dashboard'],
      ['GET /api/policies', 'GET', '/api/policies'],
      ['GET /api/claims', 'GET', '/api/claims'],
      ['GET /api/notifications', 'GET', '/api/notifications'],
      ['GET /api/finance/summary', 'GET', '/api/finance/summary'],
      ['GET /api/account/profile', 'GET', '/api/account/profile'],
      ['PATCH /api/account/profile', 'PATCH', '/api/account/profile', { fullName: 'Persona Sintética' }],
      [
        'POST /api/finance/expenses',
        'POST',
        '/api/finance/expenses',
        {
          expenseType: 'other',
          description: 'Gasto sintético',
          amount: '10.00',
          currency: 'CRC',
          incurredOn: '2026-12-01',
        },
      ],
      ['GET /api/finance/expenses', 'GET', '/api/finance/expenses'],
    ];
    const samples = new Map(OPERATIONS.map(([name]) => [name, []]));
    const started = performance.now();
    await Promise.all(
      tokens.map(async (token) => {
        for (let round = 0; round < iterations; round += 1)
          for (const [name, method, url, body] of OPERATIONS) {
            const from = performance.now();
            const response = await fetch(`${base}${url}`, {
              method,
              headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
              body: body && JSON.stringify(body),
            });
            await response.arrayBuffer();
            samples.get(name).push(performance.now() - from);
            if (!response.ok) throw new Error(`${name} respondió ${response.status}`);
          }
      }),
    );
    const seconds = (performance.now() - started) / 1000;

    const row = (name, values) => {
      const sorted = [...values].sort((a, b) => a - b);
      const ms = (value) => Math.round(value);
      return {
        operacion: name,
        muestras: sorted.length,
        p50: ms(percentile(sorted, 50)),
        p95: ms(percentile(sorted, 95)),
        max: ms(sorted.at(-1)),
      };
    };
    const all = [...samples.values()].flat();
    const total = row('TOTAL', all);
    console.table([...samples].map(([name, values]) => row(name, values)).concat(total));
    console.log(
      `Usuarios ${USERS} · iteraciones ${iterations} · ${all.length} peticiones en ${seconds.toFixed(1)} s · ` +
        `pool ${env.DB_POOL_MAX} · Node ${process.version} · ${os.cpus().length} CPU lógicas`,
    );
    console.log(`RNF-05 (p95 < ${LIMIT_MS} ms): ${total.p95 < LIMIT_MS ? 'CUMPLE en local' : 'NO CUMPLE'}`);
    if (total.p95 >= LIMIT_MS) process.exitCode = 1;
  } finally {
    server?.closeAllConnections();
    server?.close();
    await clear();
    await models.sequelize.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
