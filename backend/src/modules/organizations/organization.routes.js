// Rutas de organizaciones y administración de acceso (tarea 1.6).
// Autenticación Bearer (sin cookies): no aplica CSRF. La autorización se decide aquí, en el
// servidor, con el rol y la organización leídos de la base en requireAuth.
const express = require('express');
const requireAuth = require('../../middlewares/require-auth');
const { requireActiveOrganization, requireOrganizationScope, requireRole } = require('../../middlewares/require-role');
const schema = require('./organization.schema');
const service = require('./organization.service');
const accessService = require('../identity-access/access-assignment.service');
const { attachAccessContext } = require('../../shared/access/access-context');
const businessService = require('./business.service');
const platformService = require('../platform-administration/platform.service');

const handle = (fn) => async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  try {
    return await fn(req, res);
  } catch (error) {
    return next(error);
  }
};

// /api/organizations: lectura de metadatos institucionales.
const organizationsRouter = express.Router();
organizationsRouter.use(requireAuth());
organizationsRouter.get(
  '/current/business',
  requireRole('insurer_manager'),
  requireActiveOrganization(),
  attachAccessContext(),
  handle(async (req, res) => res.json({ dashboard: await businessService.getBusinessDashboard(req.accessContext) })),
);
organizationsRouter.get(
  '/current',
  requireRole('insurer_manager'),
  requireActiveOrganization(),
  handle(async (req, res) => res.json({ organization: await service.getOrganization(req.auth.organizationId) })),
);
organizationsRouter.get(
  '/:organizationId',
  requireRole('insurer_manager', 'platform_admin'),
  requireOrganizationScope(),
  handle(async (req, res) =>
    res.json({ organization: await service.getOrganization(schema.parseId(req.params.organizationId)) }),
  ),
);

// /api/admin: solo platform_admin. Sin acceso a contenido privado de asegurados.
const adminRouter = express.Router();
adminRouter.use(requireAuth(), requireRole('platform_admin'), attachAccessContext());
adminRouter.get(
  '/dashboard',
  handle(async (req, res) => res.json({ dashboard: await platformService.getSystemOverview(req.accessContext) })),
);
adminRouter.get(
  '/system-status',
  handle(async (req, res) => res.json({ status: await platformService.getSystemOverview(req.accessContext) })),
);
adminRouter.get(
  '/ai-engine',
  handle(async (req, res) => res.json(await platformService.getAiEngine(req.accessContext, req.query.days))),
);
adminRouter.get(
  '/organizations',
  handle(async (req, res) => res.json({ organizations: await service.listOrganizations() })),
);
adminRouter.post(
  '/organizations',
  handle(async (req, res) =>
    res.status(201).json({ organization: await service.createOrganization(schema.parseCreateOrganization(req.body)) }),
  ),
);
adminRouter.patch(
  '/organizations/:organizationId',
  handle(async (req, res) => {
    const id = schema.parseId(req.params.organizationId);
    const { isActive } = schema.parseUpdateOrganizationStatus(req.body);
    return res.json({ organization: await accessService.setOrganizationStatus(id, isActive) });
  }),
);
adminRouter.get(
  '/users',
  handle(async (req, res) =>
    res.json({ user: await accessService.findAccountByEmail(schema.parseUserLookup(req.query).email) }),
  ),
);
adminRouter.put(
  '/users/:userId/access',
  handle(async (req, res) => {
    const targetId = schema.parseId(req.params.userId);
    const access = schema.parseAssignAccess(req.body);
    return res.json({ user: await accessService.assignAccess(req.auth.userId, targetId, access) });
  }),
);

module.exports = { adminRouter, organizationsRouter };
