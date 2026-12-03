// Barrera previa a CUALQUIER limpieza de datos en pruebas de integración.
// Verifica la identidad efectiva de la MISMA conexión (sequelize) que ejecutará el borrado.
const { IDENTITY_SQL, checkTestIdentity } = require('../../src/config/environment-guard');

async function assertTestDatabase(sequelize) {
  if (process.env.NODE_ENV !== 'test') throw new Error('Limpieza bloqueada: NODE_ENV no es test');
  return sequelize.transaction(async (transaction) => {
    const result = await sequelize.query(IDENTITY_SQL, { transaction });
    const rows = Array.isArray(result) ? result[0] : undefined;
    if (!Array.isArray(rows) || rows.length !== 1 || !rows[0] || typeof rows[0] !== 'object') {
      throw new Error('Limpieza bloqueada: identidad de base incompleta o ambigua');
    }
    const problems = checkTestIdentity(rows[0], 'app');
    if (problems.length > 0) throw new Error(`Limpieza bloqueada: ${problems.join('; ')}`);
    return transaction;
  });
}

async function withTestDatabase(sequelize, cleanup) {
  if (typeof cleanup !== 'function') throw new TypeError('La limpieza protegida requiere un callback');
  if (process.env.NODE_ENV !== 'test') throw new Error('Limpieza bloqueada: NODE_ENV no es test');
  return sequelize.transaction(async (transaction) => {
    const result = await sequelize.query(IDENTITY_SQL, { transaction });
    const rows = Array.isArray(result) ? result[0] : undefined;
    if (!Array.isArray(rows) || rows.length !== 1 || !rows[0] || typeof rows[0] !== 'object') {
      throw new Error('Limpieza bloqueada: identidad de base incompleta o ambigua');
    }
    const problems = checkTestIdentity(rows[0], 'app');
    if (problems.length > 0) throw new Error(`Limpieza bloqueada: ${problems.join('; ')}`);
    return cleanup(transaction);
  });
}

module.exports = { assertTestDatabase, withTestDatabase };
