// Regla local de ESLint: límites entre módulos de dominio (ADR 0004 y ADR 0016).
//
// Dentro de src/modules/<modulo>/ un módulo SOLO puede consumir de otro módulo su
// servicio público (<otro>/<nombre>.service.js). Además:
//   - El registro central (src/database/models.js) puede requerir los *.model.js.
//   - Fuera de src/modules (p. ej. app.js) se pueden requerir *.service.js y *.routes.js.
//   - Un módulo que requiere el registro central solo puede tomar `sequelize` y SUS
//     propios modelos (según la opción modelOwners). Así el registro no se convierte en
//     un atajo para leer modelos de otro módulo.
//   - require()/import() con una ruta no literal se reporta: no se puede verificar.
//
// Limitaciones (documentadas en ADR 0016): es análisis estático. No detecta alias
// creados después (const m = models; m.Otro), reexportaciones a través de archivos
// intermedios de otro módulo que sí sean públicos, ni accesos en tiempo de ejecución.
// ESLint es una ayuda de calidad, NO una barrera de seguridad.
const path = require('node:path');

const toPosix = (p) => p.split(path.sep).join('/');
const stripJs = (name) => name.replace(/\.js$/, '');

function literalSpecifier(node) {
  if (!node) return null;
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node.type === 'TemplateLiteral' && node.expressions.length === 0) return node.quasis[0].value.cooked;
  return null;
}

/** @type {import('eslint').Rule.RuleModule} */
module.exports = {
  meta: {
    type: 'problem',
    docs: { description: 'Restringe las dependencias entre módulos de dominio a sus servicios públicos' },
    schema: [
      {
        type: 'object',
        properties: {
          srcDir: { type: 'string' },
          modelRegistry: { type: 'string' },
          modelOwners: { type: 'object', additionalProperties: { type: 'string' } },
        },
        required: ['srcDir'],
        additionalProperties: false,
      },
    ],
    messages: {
      crossModule:
        'El módulo "{{from}}" no puede importar "{{target}}" del módulo "{{to}}": use su servicio público (*.service.js).',
      outsideModule:
        'Fuera de src/modules solo se pueden importar *.service.js o *.routes.js de un módulo ("{{target}}").',
      dynamic: 'Importación no literal: no se puede verificar el límite entre módulos.',
      foreignModel:
        'El módulo "{{from}}" no puede tomar el modelo "{{model}}" (pertenece a "{{owner}}") del registro central: use el servicio de ese módulo.',
      unknownModel: 'El modelo "{{model}}" no tiene módulo propietario declarado en modelOwners.',
      unverifiableRegistry: 'Acceso al registro de modelos que no se puede verificar (acceso dinámico o ...resto).',
    },
  },

  create(context) {
    const options = context.options[0];
    const srcDir = path.resolve(options.srcDir);
    const registryRel = options.modelRegistry ?? 'database/models.js';
    const modelOwners = options.modelOwners ?? {};
    const filename = path.resolve(context.filename);
    const fileRel = toPosix(path.relative(srcDir, filename));

    // Archivos fuera de src/ no se analizan.
    if (fileRel.startsWith('..') || path.isAbsolute(fileRel)) return {};

    const fileParts = fileRel.split('/');
    const fromModule = fileParts[0] === 'modules' ? fileParts[1] : null;
    const isRegistry = fileRel === registryRel;

    function checkModelName(node, model) {
      if (model === 'sequelize') return;
      const owner = modelOwners[model];
      if (owner === undefined) {
        context.report({ node, messageId: 'unknownModel', data: { model } });
      } else if (owner !== fromModule) {
        context.report({ node, messageId: 'foreignModel', data: { from: fromModule, model, owner } });
      }
    }

    function checkMember(member) {
      if (member.computed) {
        context.report({ node: member, messageId: 'unverifiableRegistry' });
      } else {
        checkModelName(member.property, member.property.name);
      }
    }

    // Revisa qué se toma del registro central cuando lo requiere un módulo.
    function checkRegistryUsage(callNode) {
      const parent = callNode.parent;
      if (parent.type === 'MemberExpression' && parent.object === callNode) return checkMember(parent);
      if (parent.type !== 'VariableDeclarator' || parent.init !== callNode) {
        return context.report({ node: callNode, messageId: 'unverifiableRegistry' });
      }
      if (parent.id.type === 'ObjectPattern') {
        for (const prop of parent.id.properties) {
          if (prop.type === 'RestElement' || prop.computed) {
            context.report({ node: prop, messageId: 'unverifiableRegistry' });
          } else {
            checkModelName(prop.key, prop.key.name ?? prop.key.value);
          }
        }
        return undefined;
      }
      // const models = require('...models'): revisar cada uso de la variable.
      for (const variable of context.sourceCode.getDeclaredVariables(parent)) {
        for (const ref of variable.references) {
          const use = ref.identifier.parent;
          if (ref.init) continue;
          if (use.type === 'MemberExpression' && use.object === ref.identifier) {
            checkMember(use);
          } else {
            context.report({ node: ref.identifier, messageId: 'unverifiableRegistry' });
          }
        }
      }
      return undefined;
    }

    function check(node, sourceNode) {
      const specifier = literalSpecifier(sourceNode);
      if (specifier === null) {
        if (fromModule) context.report({ node, messageId: 'dynamic' });
        return;
      }
      // Paquetes (express, node:fs…) no son módulos de dominio.
      if (!specifier.startsWith('.') && !path.isAbsolute(specifier)) return;

      const targetRel = toPosix(path.relative(srcDir, path.resolve(path.dirname(filename), specifier)));
      const targetParts = targetRel.split('/');

      if (fromModule && stripJs(targetRel) === stripJs(registryRel)) {
        checkRegistryUsage(node);
        return;
      }
      if (targetParts[0] !== 'modules' || targetParts.length < 3) return; // shared, config, database…

      const toModule = targetParts[1];
      if (fromModule === toModule) return; // importación interna del mismo módulo
      const isRootFile = targetParts.length === 3;
      const base = targetParts[2];

      if (isRootFile && /\.service(\.js)?$/.test(base)) return;
      if (isRegistry && isRootFile && /\.model(\.js)?$/.test(base)) return;
      if (!fromModule && isRootFile && /\.routes(\.js)?$/.test(base)) return;

      if (fromModule) {
        context.report({ node, messageId: 'crossModule', data: { from: fromModule, to: toModule, target: specifier } });
      } else {
        context.report({ node, messageId: 'outsideModule', data: { target: specifier } });
      }
    }

    return {
      CallExpression(node) {
        if (node.callee.type === 'Identifier' && node.callee.name === 'require') check(node, node.arguments[0]);
      },
      ImportExpression(node) {
        check(node, node.source);
      },
    };
  },
};
