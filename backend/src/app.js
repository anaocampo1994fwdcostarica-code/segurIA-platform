// Configura la aplicación Express SIN abrir un puerto.
// Separarlo de index.js permite probar la app con Supertest (doc FWD 01 §7).
const express = require('express');
const notFound = require('./middlewares/not-found');
const errorHandler = require('./middlewares/error-handler');
const requireJsonBody = require('./middlewares/require-json-body');
const { isDatabaseReady } = require('./database/readiness');
const { registerDocumentation } = require('./routes/docs');
const { createSecurityMiddleware } = require('./middlewares/security');
const security = require('./config/security');
const env = require('./config/env');
const { authRouter, legalDocumentsRouter } = require('./modules/identity-access/registration.routes');
const { sessionRouter } = require('./modules/identity-access/auth.routes');
const { adminRouter, organizationsRouter } = require('./modules/organizations/organization.routes');
const { adminPrivacyRouter, privacyRouter } = require('./modules/identity-access/privacy.routes');
const intelligenceRouter = require('./modules/insurance-intelligence/intelligence.routes');
const {
  claimInsightsRouter,
  documentInsightsRouter,
  financeInsightsRouter,
  policyInsightsRouter,
} = require('./modules/insurance-intelligence/business.routes');
const {
  adminKnowledgeRouter,
  knowledgeRouter,
  organizationKnowledgeRouter,
} = require('./modules/knowledge/knowledge.routes');
const manualCaptureRouter = require('./modules/notifications/manual-capture.routes');
const policyRouter = require('./modules/insurance-policies/policy.routes');
const documentRouter = require('./modules/document-management/document.routes');
const claimsRouter = require('./modules/claims-tracking/claims.routes');
const documentLibraryRouter = require('./modules/document-library/library.routes');
const financeRouter = require('./modules/insurance-finance/finance.routes');
const {
  assistanceRouter,
  managerRouter: assistanceManagerRouter,
  providersRouter,
} = require('./modules/assistance/assistance.routes');
const {
  adminCatalogRouter,
  catalogRouter: catalogsRouter,
  organizationCatalogRouter,
  publicCatalogRouter,
} = require('./modules/catalogs/catalog.routes');
const dashboardRouter = require('./modules/dashboard/dashboard.routes');
const automationRouter = require('./modules/notifications/internal.routes');
const notificationsRouter = require('./modules/notifications/notifications.routes');
const resendWebhookRouter = require('./modules/notifications/resend-webhook.routes');
const adminAutomationRouter = require('./modules/notifications/automation-admin.routes');
const {
  catalogRouter: insuranceCatalogRouter,
  organizationRouter: organizationProductsRouter,
} = require('./modules/insurance-policies/product.routes');

const { requestContext } = require('./shared/context/request-context');
const adminAuditRouter = require('./modules/platform-administration/audit.routes');
const adminIntegrationRouter = require('./modules/platform-administration/integration.routes');
const accountRouter = require('./modules/identity-access/profile.routes');
const app = express();

// 1. Seguridad: no revelar la tecnología del servidor (cabecera X-Powered-By).
//    helmet, cors y rate limit se agregan en la tarea de seguridad perimetral.
app.disable('x-powered-by');
app.set('trust proxy', security.TRUST_PROXY);

const { helmetMiddleware, corsMiddleware, limiter } = createSecurityMiddleware();
app.use(helmetMiddleware);
app.use(requestContext);
if (env.MANUAL_CAPTURE_ENABLED) app.use('/__manual/capture', manualCaptureRouter);
// HU-28: eventos firmados del proveedor de correo (cuerpo crudo y límite propio).
app.use('/api/webhooks', resendWebhookRouter);
app.use(corsMiddleware);
app.use(limiter);
// M12: disparos de n8n firmados y sin cuerpo (antes del contrato JSON).
app.use('/api/internal', automationRouter);

// 2. Contrato JSON: un cuerpo con otro tipo de contenido → 415 (decisión D1).
//    Las futuras rutas multipart (carga de documentos) se registrarán ANTES de esta línea.
app.use(
  requireJsonBody({
    allowMultipart: (req) =>
      req.method === 'POST' &&
      (req.path === '/api/policies' ||
        /^\/api\/policies\/[0-9a-f-]{36}\/versions$/i.test(req.path) ||
        /^\/api\/policies\/[0-9a-f-]{36}\/contract-documents$/i.test(req.path) ||
        /^\/api\/organizations\/current\/insurance-products\/[0-9a-f-]{36}\/terms$/i.test(req.path) ||
        req.path === '/api/documents' ||
        req.path === '/api/document-library' ||
        /^\/api\/claims\/[0-9a-f-]{36}\/expedient\/files$/i.test(req.path)),
  }),
);

// 3. Parseo: JSON (incluidos los tipos +json) con límite de tamaño (peticiones mayores → 413).
app.use(express.json({ limit: '100kb', type: ['application/json', 'application/*+json'] }));

// 4. Rutas.
//    health: el proceso HTTP responde (no consulta dependencias).
app.get('/api/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

//    ready: la aplicación puede atender peticiones porque PostgreSQL responde.
app.get('/api/ready', async (req, res) => {
  const databaseReady = await isDatabaseReady();
  if (databaseReady) {
    return res.status(200).json({ status: 'ready', database: 'ok' });
  }
  return res.status(503).json({ status: 'not_ready', database: 'unavailable' });
});

// Documentación técnica: solo desarrollo y pruebas; producción queda cerrada.
app.use('/api/legal-documents', legalDocumentsRouter);
//    Catálogos: sin sesión solo preguntas frecuentes y contacto comercial.
app.use('/api/public/catalogs', publicCatalogRouter);
app.use('/api/auth', authRouter);
//    Sesión (login, refresh, logout, csrf, me, recuperación): cookies y CSRF solo aquí.
app.use('/api/auth', sessionRouter);
// M02/M09: solo el titular autenticado puede cargar y leer sus versiones originales.
// ADR 0034: lecturas/solicitudes de resultados de agentes, antes del router de cada dominio.
app.use('/api/policies', policyInsightsRouter);
app.use('/api/documents', documentInsightsRouter);
app.use('/api/claims', claimInsightsRouter);
app.use('/api/finance', financeInsightsRouter);
app.use('/api/policies', policyRouter);
app.use('/api/documents', documentRouter);
app.use('/api/document-library', documentLibraryRouter);
app.use('/api/claims', claimsRouter);
app.use('/api/finance', financeRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/assistance', assistanceRouter);
app.use('/api/providers', providersRouter);
app.use('/api/catalogs', catalogsRouter);
app.use('/api/organizations/current', assistanceManagerRouter);
app.use('/api/insurance-products', insuranceCatalogRouter);
// Fases 3 y 4: agentes (solo titular) y Knowledge. Antes de /api/organizations y /api/admin.
app.use('/api/ai', intelligenceRouter);
app.use('/api/knowledge', knowledgeRouter);
app.use('/api/organizations/current/knowledge', organizationKnowledgeRouter);
app.use('/api/admin/knowledge', adminKnowledgeRouter);
app.use('/api/organizations/current/insurance-products', organizationProductsRouter);
app.use('/api/organizations/current/catalogs', organizationCatalogRouter);
//    Organizaciones y administración de acceso (tarea 1.6): Bearer + rol/organización desde la base.
app.use('/api/organizations', organizationsRouter);
//    Centro de Privacidad (tarea 1.7): AccessContext; antes de /api/admin para no autenticar dos veces.
app.use('/api/privacy', privacyRouter);
//    RF-15: perfil propio, para cualquier rol autenticado.
app.use('/api/account', accountRouter);
app.use('/api/admin/privacy-requests', adminPrivacyRouter);
app.use('/api/admin/automation-runs', adminAutomationRouter);
app.use('/api/admin/audit-logs', adminAuditRouter);
app.use('/api/admin/integrations', adminIntegrationRouter);
app.use('/api/admin/catalogs', adminCatalogRouter);
app.use('/api/admin', adminRouter);

registerDocumentation(app);

// 5. Ruta no encontrada (404).
app.use(notFound);

// 6. Manejador de errores: siempre el último.
app.use(errorHandler);

module.exports = app;
