// C04: el documento del modelo de datos debe coincidir con el catálogo real tras las migraciones.
const fs = require('node:fs');
const { sequelize } = require('../../src/database/models');
const { OUTPUT, readCatalog, render } = require('../../scripts/generate-data-dictionary');

afterAll(() => sequelize.close());

test('el diagrama y el diccionario versionados reflejan las migraciones aplicadas', async () => {
  const expected = render(await readCatalog(sequelize));
  const current = fs.readFileSync(OUTPUT, 'utf8').replace(/\r\n/g, '\n');
  // Si falla: node scripts/generate-data-dictionary.js
  expect(current).toBe(expected);
});
