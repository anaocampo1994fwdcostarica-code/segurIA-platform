const tokens = require('./email-verification.service');
const schema = require('./email-verification.schema');
const notifications = require('../notifications/notifications.service');
const generic = { message: 'Si la solicitud puede procesarse, se continuará con la verificación.' };
async function verify(req, res, next) {
  try {
    return res.status(200).json(await tokens.verifyEmail(schema.parseVerify(req.body).token));
  } catch (error) {
    return next(error);
  }
}
async function resend(req, res, next) {
  try {
    const { email } = schema.parseResend(req.body);
    await notifications.withEmailEmissionLock(email, async () => {
      const data = await tokens.resendVerification(email);
      if (!data) return;
      void notifications.sendVerificationEmail(data).catch(() => {});
    });
    return res.status(202).json(generic);
  } catch (error) {
    return next(error);
  }
}
module.exports = { resend, verify };
