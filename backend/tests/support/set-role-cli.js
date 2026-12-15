// R107: solo el dueño de las tablas concede o retira `platform_admin`. Este proceso hijo lo hace con
// el MIGRADOR de pruebas (database.test.js verifica antes la identidad de seguria_test), para que
// Jest nunca reciba sus credenciales. Solo actúa sobre cuentas sintéticas *.example.test
// o ya anonimizadas por una baja de prueba.
// Uso: node set-role-cli.js <userId> <rol>
const { Client } = require('pg');
const buildTestConfig = require('../../src/config/database.test.js');

(async () => {
  const [userId, role] = process.argv.slice(2);
  const { test: cfg } = await buildTestConfig();
  const client = new Client({
    host: cfg.host,
    port: cfg.port,
    user: cfg.username,
    password: cfg.password,
    database: cfg.database,
    application_name: 'seguria-test-set-role',
  });
  await client.connect();
  try {
    const { rowCount } = await client.query(
      `UPDATE public.user_roles SET role_code = $2
        WHERE user_id = $1
          AND EXISTS (SELECT 1 FROM public.users WHERE id = $1 AND (email LIKE '%.example.test'
            OR (status = 'deleted' AND email LIKE 'deleted-%@invalid.invalid')))`,
      [userId, role],
    );
    if (rowCount !== 1) throw new Error('Cuenta sintética no encontrada');
  } finally {
    await client.end();
  }
})().catch((error) => {
  process.stderr.write(`No se cambió el rol: ${error.code ?? error.message}\n`);
  process.exit(1);
});
