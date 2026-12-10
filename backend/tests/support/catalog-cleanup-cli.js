// La aplicación no puede borrar elementos de catálogo: la limpieza la hace el MIGRADOR de pruebas en
// un proceso hijo (database.test.js verifica antes la identidad de seguria_test) y solo toca filas
// creadas por cuentas sintéticas de la suite que lo invoca (por omisión, la de catálogos).
const { Client } = require('pg');
const buildTestConfig = require('../../src/config/database.test.js');

const domain = process.argv[2] ?? '@catalogs.example.test';
if (!/^@[a-z-]+\.example\.test$/.test(domain)) {
  process.stderr.write('Dominio sintético no válido\n');
  process.exit(1);
}

(async () => {
  const { test: cfg } = await buildTestConfig();
  const client = new Client({
    host: cfg.host,
    port: cfg.port,
    user: cfg.username,
    password: cfg.password,
    database: cfg.database,
    application_name: 'seguria-test-catalog-cleanup',
  });
  await client.connect();
  try {
    const authors = `SELECT id FROM public.users WHERE email LIKE '%${domain}'`;
    // Primero las hojas: la clave padre es RESTRICT.
    let removed;
    do {
      ({ rowCount: removed } = await client.query(
        `DELETE FROM public.catalog_items i WHERE i.created_by IN (${authors})
            AND NOT EXISTS (SELECT 1 FROM public.catalog_items c WHERE c.parent_id = i.id)`,
      ));
    } while (removed > 0);
  } finally {
    await client.end();
  }
})().catch((error) => {
  process.stderr.write(`No se limpiaron los catálogos: ${error.code ?? error.message}\n`);
  process.exit(1);
});
