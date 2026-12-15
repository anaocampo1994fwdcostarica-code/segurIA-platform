const swaggerUi = require('swagger-ui-express');
const openapi = require('../../openapi/seguria.openapi.json');

// Cerrada en demo y producción por CUALQUIERA de las dos variables: una sola mal puesta no la abre.
function isDocumentationEnabled(nodeEnv = process.env.NODE_ENV, appEnv = process.env.APP_ENV) {
  if (appEnv === 'demo' || appEnv === 'production') return false;
  return nodeEnv === 'development' || nodeEnv === 'test';
}

function registerDocumentation(app, nodeEnv = process.env.NODE_ENV, appEnv = process.env.APP_ENV) {
  if (!isDocumentationEnabled(nodeEnv, appEnv)) return false;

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
