const audit = require('../platform-administration/audit.service');
const { UniqueConstraintError } = require('sequelize');
const { sequelize, User, UserConsent } = require('../../database/models');
const { hashPassword } = require('./password.service');
const {
  evaluateRegistrationVersions,
  findRegistrationVersions,
  validateDecisions,
} = require('./legal-document.service');
const { createVerificationToken } = require('./email-verification.service');
const { sendVerificationEmail, withEmailEmissionLock } = require('../notifications/notifications.service');

const GENERIC_REGISTRATION_RESPONSE = Object.freeze({
  message: 'Si la solicitud puede procesarse, se continuará con el registro de la cuenta.',
});
const PERSISTED_DECISIONS = Object.freeze({
  terms_and_conditions: 'granted',
  privacy_notice: 'presented',
  specific_consent: 'granted',
});

async function registerInsured({ fullName, email, password, legalDecisions }) {
  return withEmailEmissionLock(email, async () => {
    const outcome = await sequelize.transaction(async (transaction) => {
      const versions = evaluateRegistrationVersions(await findRegistrationVersions({ transaction, lock: true }));
      const decisions = validateDecisions(legalDecisions, versions);
      const passwordHash = await hashPassword(password);
      let user;
      try {
        user = await User.create(
          {
            fullName,
            email,
            passwordHash,
            role: 'insured',
            status: 'pending_email_verification',
            emailVerifiedAt: null,
          },
          { transaction },
        );
      } catch (error) {
        if (error instanceof UniqueConstraintError) return { response: GENERIC_REGISTRATION_RESPONSE };
        throw error;
      }
      const acceptedAt = new Date();
      await UserConsent.bulkCreate(
        decisions.map(({ version, decision }) => ({
          userId: user.id,
          legalDocumentVersionId: version.id,
          purpose: version.document.documentType,
          decision: decision === 'declined' ? 'revoked' : PERSISTED_DECISIONS[version.document.documentType],
          grantedAt: acceptedAt,
        })),
        { transaction },
      );
      const verification = await createVerificationToken(user.id, { transaction });
      await audit.record({ action: 'auth.registered', actorUserId: user.id, actorRole: user.role }, { transaction });
      return {
        response: GENERIC_REGISTRATION_RESPONSE,
        delivery: { to: user.email, userId: user.id, ...verification },
      };
    });
    if (outcome.delivery) {
      void sendVerificationEmail(outcome.delivery).catch(() => {});
    }
    return outcome.response;
  });
}

module.exports = { GENERIC_REGISTRATION_RESPONSE, registerInsured };
