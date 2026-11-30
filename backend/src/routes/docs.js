const swaggerUi = require('swagger-ui-express');
const openapi = require('../../openapi/seguria.openapi.json');

function isDocumentationEnabled(nodeEnv = process.env.NODE_ENV) {
  return nodeEnv === 'development' || nodeEnv === 'test';
}

function registerDocumentation(app, nodeEnv = process.env.NODE_ENV) {
  if (!isDocumentationEnabled(nodeEnv)) return false;

  app.get('/api/docs/openapi.json', (req, res) => {
    res.type('application/json').send(openapi);
  });

  app.use(
    '/api/docs',
    swaggerUi.serve,
    swaggerUi.setup(openapi, {
      customSiteTitle: 'SegurIA — Documentación de API',
      swaggerOptions: {
        validatorUrl: null,
        persistAuthorization: false,
        displayRequestDuration: true,
      },
    }),
  );
  return true;
}

module.exports = { isDocumentationEnabled, registerDocumentation };
