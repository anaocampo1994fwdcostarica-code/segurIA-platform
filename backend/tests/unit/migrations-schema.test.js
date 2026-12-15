// Las migraciones no pueden fijar el esquema: en local las tablas están en "public" y en la demo en
// "seguria" (search_path del rol, ADR 0020). addColumn, removeColumn y describeTable de Sequelize
// anteponen "public" cuando no se indica esquema y fallan en la demo (20261219000001, 14/12).
const fs = require('node:fs');
const path = require('node:path');

const directory = path.resolve(__dirname, '../../src/database/migrations');
const files = fs.readdirSync(directory).filter((name) => name.endsWith('.js'));

test.each(files)('%s no fija el esquema public', (name) => {
  const source = fs.readFileSync(path.join(directory, name), 'utf8');

  expect(source).not.toMatch(/\.(addColumn|removeColumn|describeTable)\s*\(/);
  expect(source).not.toMatch(/\bpublic\.[a-z_]+|"public"\./i);
});
