// RF-15 / HU-15: datos personales NO contractuales de la propia cuenta, para cualquier rol. Hoy el
// único dato editable es el nombre: el correo es la credencial y rol y organización los asigna la
// administración. No toca pólizas, documentos ni membresías.
const audit = require('../platform-administration/audit.service');
const { User } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const { guardDatabase } = require('../../shared/database/guard-database');

const notFound = () => new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
const serialize = (user) => ({ fullName: user.fullName, email: user.email, role: user.role });

const findActive = async (userId) => {
  const user = await User.findOne({
    where: { id: userId, status: 'active' },
    attributes: ['id', 'fullName', 'email', 'role'],
  });
  if (!user) throw notFound();
  return user;
};

const getProfile = (userId) => guardDatabase(async () => serialize(await findActive(userId)));

/** Solo cuentas activas: una petición en vuelo no puede restaurar el nombre tras la baja. */
async function updateFullName(userId, fullName) {
  const [updated] = await User.update({ fullName }, { where: { id: userId, status: 'active' } });
  if (updated === 0) throw notFound();
  await audit.record({ action: 'privacy.rectified' });
}

const updateProfile = (userId, { fullName }) =>
  guardDatabase(async () => {
    const user = await findActive(userId);
    await updateFullName(userId, fullName);
    return serialize({ fullName, email: user.email, role: user.role });
  });

module.exports = { getProfile, updateFullName, updateProfile };
