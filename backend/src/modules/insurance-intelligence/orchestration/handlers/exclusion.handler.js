const answers = require('../../answer.service');
const { profileHandler } = require('./profile.handler');

module.exports = profileHandler('exclusion_ai', 'exclusions', answers.askExclusions);
