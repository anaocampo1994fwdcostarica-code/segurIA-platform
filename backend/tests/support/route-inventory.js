// Inventario de las rutas REALMENTE registradas en Express. Debe requerirse ANTES que la app:
// Express 5 no conserva el prefijo de montaje, así que se anota al registrarlo.
const express = require('express');

const original = express.Router.prototype.use;
express.Router.prototype.use = function use(...args) {
  const before = this.stack.length;
  const result = original.apply(this, args);
  const path = typeof args[0] === 'string' ? args[0] : '';
  for (const layer of this.stack.slice(before)) layer.mountPath = path;
  return result;
};

const join = (prefix, path) => `${prefix}${path === '/' ? '' : path}` || '/';

function walk(router, prefix, found) {
  for (const layer of router.stack) {
    if (layer.route)
      for (const method of Object.keys(layer.route.methods))
        found.add(`${method.toUpperCase()} ${join(prefix, layer.route.path)}`);
    else if (layer.handle?.stack) walk(layer.handle, join(prefix, layer.mountPath ?? ''), found);
  }
  return found;
}

const listRoutes = (app) => [...walk(app.router, '', new Set())].sort();

/** Manejadores montados sin ruta (middlewares, estáticos, subaplicaciones): también exponen. */
function listHandlers(router, prefix = '', found = new Set()) {
  for (const layer of router.stack) {
    if (layer.route) continue;
    const path = join(prefix, layer.mountPath ?? '');
    if (layer.handle?.stack) listHandlers(layer.handle, path, found);
    else found.add(`${path || '(raíz)'} ${layer.handle.name || 'anónimo'}`);
  }
  return found;
}

module.exports = { listHandlers: (app) => [...listHandlers(app.router)].sort(), listRoutes };
