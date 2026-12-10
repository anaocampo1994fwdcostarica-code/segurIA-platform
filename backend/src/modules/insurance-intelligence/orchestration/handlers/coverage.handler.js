const answers = require('../../answer.service');
const { profileHandler } = require('./profile.handler');

module.exports = profileHandler('coverage_ai', 'coverage', answers.askCoverage);
