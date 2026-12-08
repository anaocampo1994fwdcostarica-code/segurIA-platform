// Alta y retirada controladas de administradores sintéticos (R107): la cuenta nace sin privilegio con
// el rol de la aplicación y el migrador de pruebas, en un proceso hijo, le asigna el rol.
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { RESERVED_PREFIXES } = require('../../src/config/env-files');

function setTestRole(userId, role) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !RESERVED_PREFIXES.some((prefix) => name.startsWith(prefix))),
  );
  const result = spawnSync(process.execPath, [path.join(__dirname, 'set-role-cli.js'), userId, role], {
    cwd: path.resolve(__dirname, '..', '..'),
    env,
    encoding: 'utf8',
    timeout: 60_000,
  });
  if (result.status !== 0) throw new Error(`set-role-cli falló: ${result.stderr}`);
}

/** Equivale a User.create, también para platform_admin. */
async function createTestUser(User, attributes) {
  if (attributes.role !== 'platform_admin') return User.create(attributes);
  const user = await User.create({ ...attributes, role: 'insured' });
  setTestRole(user.id, 'platform_admin');
  return user.reload();
}

/**
 * R110: la aplicación no puede borrar un administrador. Antes de una limpieza, el migrador de
 * pruebas retira ese rol. Se llama FUERA de la transacción de limpieza (evita autobloqueos).
 */
async function releaseTestAdmins() {
  const { User } = require('../../src/database/models');
  const admins = await User.findAll({ where: { role: 'platform_admin' }, attributes: ['id'] });
  for (const { id } of admins) setTestRole(id, 'insured');
}

module.exports = { createTestUser, releaseTestAdmins, setTestRole };
