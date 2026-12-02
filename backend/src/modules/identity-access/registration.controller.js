const { getRegistrationDocuments } = require('./legal-document.service');
const { parseRegistration } = require('./registration.schema');
const { registerInsured } = require('./registration.service');

async function listRegistrationDocuments(req, res, next) {
  try {
    return res.status(200).json({ documents: await getRegistrationDocuments() });
  } catch (error) {
    return next(error);
  }
}

async function register(req, res, next) {
  try {
    return res.status(202).json(await registerInsured(parseRegistration(req.body)));
  } catch (error) {
    return next(error);
  }
}

module.exports = { listRegistrationDocuments, register };
