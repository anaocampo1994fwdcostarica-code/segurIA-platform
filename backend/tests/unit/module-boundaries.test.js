// Regla local seguria/module-boundaries probada con RuleTester (incluido en ESLint).
const path = require('node:path');
const { RuleTester } = require('eslint');
const rule = require('../../eslint-rules/module-boundaries');

const srcDir = path.resolve('/repo/src');
const file = (rel) => path.join(srcDir, ...rel.split('/'));
const options = [{ srcDir, modelOwners: { Organization: 'organizations', Policy: 'insurance-policies' } }];

const ruleTester = new RuleTester({ languageOptions: { ecmaVersion: 2024, sourceType: 'commonjs' } });

const policies = 'modules/insurance-policies/policy.service.js';
const claims = 'modules/claims-tracking/claim.service.js';

ruleTester.run('module-boundaries', rule, {
  valid: [
    // Importación interna del mismo módulo (cualquier capa).
    { code: "require('./policy.model');", filename: file(policies), options },
    { code: "require('./validators/policy.schema');", filename: file(policies), options },
    // Servicio público de otro módulo, con y sin extensión, y con plantilla literal.
    { code: "require('../insurance-policies/policy.service');", filename: file(claims), options },
    { code: "require('../insurance-policies/policy.service.js');", filename: file(claims), options },
    { code: 'require(`../insurance-policies/policy.service`);', filename: file(claims), options },
    // Ruta "alternativa" que se normaliza al mismo servicio público.
    { code: "require('../claims-tracking/../insurance-policies/policy.service');", filename: file(claims), options },
    // Código compartido, configuración, paquetes y módulos de Node.
    { code: "require('../../shared/errors/AppError');", filename: file(claims), options },
    { code: "require('express'); require('node:path');", filename: file(claims), options },
    // Registro central: puede registrar los modelos de todos los módulos.
    { code: "require('../modules/insurance-policies/policy.model');", filename: file('database/models.js'), options },
    // Un módulo toma del registro SOLO sequelize y sus propios modelos.
    {
      code: "const { sequelize, Policy } = require('../../database/models');",
      filename: file(policies),
      options,
    },
    {
      code: "const models = require('../../database/models'); models.Policy.findAll();",
      filename: file(policies),
      options,
    },
    { code: "require('../../database/models').Policy;", filename: file(policies), options },
    // Fuera de src/modules: app.js puede montar rutas y usar servicios.
    { code: "require('./modules/insurance-policies/policy.routes');", filename: file('app.js'), options },
    { code: "require('./modules/insurance-policies/policy.service');", filename: file('app.js'), options },
    // Archivos fuera de src/ no se analizan.
    { code: 'require(nombre);', filename: path.resolve('/repo/tests/x.test.js'), options },
    // Importación dinámica fuera de los módulos (p. ej. configuración) no se reporta.
    { code: 'require(ruta);', filename: file('config/x.js'), options },
  ],
  invalid: [
    // Capa interna de otro módulo.
    {
      code: "require('../insurance-policies/policy.model');",
      filename: file(claims),
      options,
      errors: [{ messageId: 'crossModule' }],
    },
    {
      code: "require('../insurance-policies/policy.controller');",
      filename: file(claims),
      options,
      errors: [{ messageId: 'crossModule' }],
    },
    // Servicio en una subcarpeta (no es la interfaz pública del módulo).
    {
      code: "require('../insurance-policies/internal/policy.service');",
      filename: file(claims),
      options,
      errors: [{ messageId: 'crossModule' }],
    },
    // Ruta alternativa que en realidad llega a una capa interna.
    {
      code: "require('../claims-tracking/../insurance-policies/policy.model');",
      filename: file(claims),
      options,
      errors: [{ messageId: 'crossModule' }],
    },
    // import() dinámico con ruta literal también se verifica.
    {
      code: "import('../insurance-policies/policy.model.js');",
      filename: file(claims),
      options,
      errors: [{ messageId: 'crossModule' }],
    },
    // Rutas no verificables.
    { code: 'require(ruta);', filename: file(claims), options, errors: [{ messageId: 'dynamic' }] },
    { code: 'import(`../${modulo}/x.service`);', filename: file(claims), options, errors: [{ messageId: 'dynamic' }] },
    // Registro central como atajo hacia el modelo de otro módulo.
    {
      code: "const { Policy } = require('../../database/models');",
      filename: file(claims),
      options,
      errors: [{ messageId: 'foreignModel' }],
    },
    {
      code: "const models = require('../../database/models'); models.Policy.findAll();",
      filename: file(claims),
      options,
      errors: [{ messageId: 'foreignModel' }],
    },
    {
      code: "require('../../database/models.js').Policy;",
      filename: file(claims),
      options,
      errors: [{ messageId: 'foreignModel' }],
    },
    {
      code: "const models = require('../../database/models'); models[nombre];",
      filename: file(claims),
      options,
      errors: [{ messageId: 'unverifiableRegistry' }],
    },
    {
      code: "const { ...todos } = require('../../database/models');",
      filename: file(claims),
      options,
      errors: [{ messageId: 'unverifiableRegistry' }],
    },
    {
      code: "const models = require('../../database/models'); usar(models);",
      filename: file(claims),
      options,
      errors: [{ messageId: 'unverifiableRegistry' }],
    },
    {
      code: "usar(require('../../database/models'));",
      filename: file(claims),
      options,
      errors: [{ messageId: 'unverifiableRegistry' }],
    },
    {
      code: "const { Desconocido } = require('../../database/models');",
      filename: file(claims),
      options,
      errors: [{ messageId: 'unknownModel' }],
    },
    // Fuera de los módulos tampoco se accede a capas internas.
    {
      code: "require('./modules/insurance-policies/policy.controller');",
      filename: file('app.js'),
      options,
      errors: [{ messageId: 'outsideModule' }],
    },
  ],
});
