// Superficie de exposición: inventario real de Express contra la matriz y acceso sin autenticación.
// Sin base de datos: toda ruta protegida debe rechazar ANTES de tocar datos.
process.env.RATE_LIMIT_MAX = '10000';
delete process.env.AUTOMATION_HMAC_SECRET;
delete process.env.RESEND_WEBHOOK_SECRET;

const { listHandlers, listRoutes } = require('../support/route-inventory');
const request = require('supertest');
const app = require('../../src/app');
const { isDocumentationEnabled } = require('../../src/routes/docs');
const { AGENTS } = require('../../src/modules/insurance-intelligence/agents/definitions');
const { listTools } = require('../../src/modules/insurance-intelligence/agents/tool-registry');
const { MATRIX, concrete } = require('../support/endpoint-matrix');

const routes = listRoutes(app);
const call = (route) => {
  const [method, path] = route.split(' ');
  return request(app)[method.toLowerCase()](concrete(path));
};
const withAccess = (filter) => Object.keys(MATRIX).filter((route) => filter(MATRIX[route]));
const PROTECTED = withAccess((entry) => entry.access === 'any' || Array.isArray(entry.access));

test('cada ruta registrada está clasificada y no sobra ninguna', () => {
  expect(routes).toEqual(Object.keys(MATRIX).sort());
});

test('no hay manejadores sin ruta fuera de las guardas y la infraestructura conocida', () => {
  const guards = /require(Auth|Role|ActiveOrganization)Middleware|attachAccessContextMiddleware/;
  expect(listHandlers(app).filter((item) => !guards.test(item))).toEqual([
    '/ anónimo',
    '/ corsMiddleware',
    '/ errorHandler',
    '/ helmetMiddleware',
    '/ jsonParser',
    '/ notFound',
    '/ requestContext',
    '/ requireJsonBodyMiddleware',
    '/api/auth cookieParser',
    '/api/docs anónimo',
    '/api/docs serveStatic',
    '/api/docs swaggerInitFn',
    '/api/internal anónimo',
    '/api/webhooks anónimo',
  ]);
});

test('solo la lista aprobada es pública', () => {
  expect(withAccess((entry) => entry.access === 'public' && !entry.documentation).sort()).toEqual([
    'GET /api/health',
    'GET /api/legal-documents/registration',
    'GET /api/public/catalogs/:catalogCode',
    'GET /api/ready',
    'POST /api/auth/forgot-password',
    'POST /api/auth/login',
    'POST /api/auth/register',
    'POST /api/auth/resend-verification',
    'POST /api/auth/reset-password',
    'POST /api/auth/verify-email',
  ]);
});

test.each(PROTECTED)('%s exige autenticación', async (route) => {
  const [method] = route.split(' ');
  for (const authorization of [null, 'Bearer no-es-un-token']) {
    let probe = call(route);
    // Origen permitido para llegar al control de sesión en la baja de cuenta.
    if (route === 'POST /api/auth/account/delete') probe = probe.set('Origin', 'http://localhost:5173');
    if (authorization) probe = probe.set('Authorization', authorization);
    const response = await (method === 'GET' ? probe : probe.send({}));
    expect([response.status, response.body.error]).toEqual([401, expect.any(String)]);
  }
});

test('sin secreto configurado, n8n y el webhook no existen', async () => {
  for (const route of withAccess((entry) => entry.access === 'hmac' || entry.access === 'webhook')) {
    expect((await call(route)).status).toBe(404);
  }
});

test('las rutas con cookie de sesión no entregan nada sin ella', async () => {
  const origin = 'http://localhost:5173';
  const logout = await call('POST /api/auth/logout').set('Origin', origin);
  expect(logout.status).toBe(204);
  const csrf = await call('GET /api/auth/csrf');
  expect(csrf.status).toBe(401);
  expect(csrf.body).not.toHaveProperty('csrfToken');
  const refresh = await call('POST /api/auth/refresh').set('Origin', origin);
  expect(refresh.status).toBe(401);
  expect(refresh.body).not.toHaveProperty('accessToken');
});

test('ninguna herramienta ni agente del motor es una ruta propia', async () => {
  expect(listTools().length).toBeGreaterThanOrEqual(16);
  for (const name of [...listTools().map((tool) => tool.name), ...Object.keys(AGENTS)]) {
    expect(routes.filter((route) => route.includes(name))).toEqual([]);
    for (const path of [`/api/${name}`, `/api/ai/${name}`, `/api/ai/tools/${name}`])
      expect([401, 404]).toContain((await request(app).post(path).send({})).status);
  }
});

test.each([
  '/__manual/capture/verification',
  '/__manual/capture/password-reset',
  '/api/debug',
  '/api/metrics',
  '/api/admin',
  '/metrics',
  '/.env',
  '/storage',
  '/uploads',
  '/package.json',
])('%s no se sirve', async (path) => {
  for (const method of ['get', 'post']) {
    const response = await request(app)[method](path);
    expect([401, 404]).toContain(response.status);
    expect(JSON.stringify(response.body)).not.toMatch(/node_modules|at \w+ \(|DB_|SECRET/);
  }
});

test('health y readiness no revelan infraestructura ni la tecnología del servidor', async () => {
  const health = await request(app).get('/api/health');
  expect(health.body).toEqual({ status: 'ok' });
  expect(health.headers).not.toHaveProperty('x-powered-by');
  const ready = await request(app).get('/api/ready');
  expect(Object.keys(ready.body).sort()).toEqual(['database', 'status']);
  expect(JSON.stringify(ready.body)).not.toMatch(/postgres|127\.0\.0\.1|localhost|seguria|port/i);
});

test.each([
  ['development', 'development', true],
  ['development', 'manual', true],
  ['test', 'development', true],
  ['production', 'demo', false],
  ['production', 'production', false],
  ['development', 'demo', false],
  ['development', 'production', false],
  ['test', 'production', false],
  ['production', 'development', false],
])('documentación interactiva con NODE_ENV=%s y APP_ENV=%s: %s', (nodeEnv, appEnv, expected) => {
  expect(isDocumentationEnabled(nodeEnv, appEnv)).toBe(expected);
});

test('el contrato OpenAPI cubre el inventario y declara seguridad en lo que no es público', () => {
  const openapi = require('../../openapi/seguria.openapi.json');
  const documented = [];
  const undeclared = [];
  for (const [path, item] of Object.entries(openapi.paths))
    for (const [method, operation] of Object.entries(item)) {
      if (method === 'parameters') continue;
      const route = `${method.toUpperCase()} ${path.replace(/\{(\w+)\}/g, ':$1')}`;
      documented.push(route);
      if (MATRIX[route]?.access !== 'public' && !(operation.security ?? openapi.security)?.length)
        undeclared.push(route);
    }
  // La propia documentación no se describe a sí misma.
  expect(documented.sort()).toEqual(
    Object.keys(MATRIX)
      .filter((route) => !MATRIX[route].documentation)
      .sort(),
  );
  expect(undeclared).toEqual([]);
});

test('la captura manual solo puede activarse en el entorno manual', () => {
  for (const [APP_ENV, NODE_ENV] of [
    ['development', 'development'],
    ['demo', 'production'],
    ['production', 'production'],
  ]) {
    const previous = { ...process.env };
    Object.assign(process.env, { APP_ENV, NODE_ENV, COOKIE_SECURE: 'true', MANUAL_CAPTURE_ENABLED: 'true' });
    const exit = jest.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('configuración rechazada');
    });
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(() => jest.isolateModules(() => require('../../src/config/env'))).toThrow('configuración rechazada');
      // Rechazada precisamente por la captura, no por otra regla.
      expect(log.mock.calls.join(' ')).toContain('captura manual');
    } finally {
      exit.mockRestore();
      log.mockRestore();
      process.env = previous;
    }
  }
});

// Entradas vacías: la validación las rechaza sin tocar la base y el limitador corta el abuso.
test.each([
  ['/api/auth/register', 5],
  ['/api/auth/verify-email', 10],
  ['/api/auth/resend-verification', 3],
  ['/api/auth/login', 10],
  ['/api/auth/forgot-password', 3],
  ['/api/auth/reset-password', 10],
])('%s valida la entrada y limita tras %i solicitudes', async (path, limit) => {
  const statuses = [];
  for (let index = 0; index <= limit; index += 1) statuses.push((await request(app).post(path).send({})).status);
  expect(statuses.slice(0, limit)).toEqual(Array(limit).fill(400));
  expect(statuses.at(-1)).toBe(429);
});

const express = require('express');
const errorHandler = require('../../src/middlewares/error-handler');

const MANAGER_ROUTERS = () => [
  require('../../src/modules/organizations/organization.routes').organizationsRouter,
  require('../../src/modules/knowledge/knowledge.routes').organizationKnowledgeRouter,
  require('../../src/modules/insurance-policies/product.routes').organizationRouter,
  require('../../src/modules/assistance/assistance.routes').managerRouter,
  require('../../src/modules/catalogs/catalog.routes').organizationCatalogRouter,
];

test('cada router institucional exige autenticación por sí mismo', async () => {
  let checked = 0;
  for (const router of MANAGER_ROUTERS()) {
    const isolated = express().use(router).use(errorHandler);
    for (const layer of router.stack.filter((item) => item.route)) {
      const [method] = Object.keys(layer.route.methods);
      const response = await request(isolated)[method](concrete(layer.route.path));
      expect(response.status).toBe(401);
      checked += 1;
    }
  }
  expect(checked).toBeGreaterThanOrEqual(14);
});
