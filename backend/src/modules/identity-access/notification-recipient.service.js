// Único dato de identidad que M12 necesita: el correo de un asegurado activo y verificado.
const { User } = require('../../database/models');

async function getRecipient(userId) {
  const user = await User.findOne({
    where: { id: userId, role: 'insured', status: 'active' },
    attributes: ['email', 'emailVerifiedAt'],
  });
  return user?.emailVerifiedAt ? { email: user.email } : null;
}

module.exports = { getRecipient };
