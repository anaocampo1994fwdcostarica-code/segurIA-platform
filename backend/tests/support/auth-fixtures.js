// Limpieza de artefactos de autenticación ANTES de borrar usuarios (FK RESTRICT).
// Debe llamarse dentro de withTestDatabase (misma transacción que verificó la identidad).
// Orden: refresh_tokens → auth_sessions → password_reset_tokens → organization_memberships →
// (users, por el llamador).
// Los refresh_tokens de una sesión se borran en un solo DELETE: la FK de sucesión es
// diferida y se comprueba al confirmar, cuando la cadena completa ya no existe.
const {
  AuthSession,
  OrganizationMembership,
  PasswordResetToken,
  PrivacyRequest,
  RefreshToken,
} = require('../../src/database/models');

async function deleteAuthArtifacts(transaction, userIds) {
  const userWhere = userIds === undefined ? {} : { userId: userIds };
  const sessions = await AuthSession.findAll({ where: userWhere, attributes: ['id'], transaction });
  if (sessions.length > 0) {
    await RefreshToken.destroy({ where: { sessionId: sessions.map((row) => row.id) }, transaction });
  }
  await AuthSession.destroy({ where: userWhere, transaction });
  await PasswordResetToken.destroy({ where: userWhere, transaction });
  // Tarea 1.6: las membresías también bloquean el borrado de usuarios (FK RESTRICT).
  await OrganizationMembership.destroy({ where: userWhere, transaction });
  // Tarea 1.7: las solicitudes de privacidad también bloquean el borrado (FK RESTRICT).
  await PrivacyRequest.destroy({ where: userWhere, transaction });
  await PrivacyRequest.destroy({ where: userIds === undefined ? {} : { handledByUserId: userIds }, transaction });
}

module.exports = { deleteAuthArtifacts };
