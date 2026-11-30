// Barrera previa a CUALQUIER limpieza de datos en pruebas de integración.
// Verifica la identidad efectiva de la MISMA conexión (sequelize) que ejecutará el borrado.
const { IDENTITY_SQL, checkTestIdentity } = require('../../src/config/environment-guard');

async function assertTestDatabase(sequelize) {
  if (process.env.NODE_ENV !== 'test') throw new Error('Limpieza bloqueada: NODE_ENV no es test');
  const [rows] = await sequelize.query(IDENTITY_SQL);
  const problems = checkTestIdentity(rows[0], 'app');
  if (problems.length > 0) throw new Error(`Limpieza bloqueada: ${problems.join('; ')}`);
}

module.exports = { assertTestDatabase };
