// Lectura autenticada: globales más lo propio. El gestor ve su organización; el asegurado, las
// aseguradoras vinculadas a sus pólizas (mismo criterio que el directorio de asistencia); el
// administrador, solo lo global. Una organización inactiva deja de publicar su catálogo.
const policies = require('../insurance-policies/policy.service');
const organizations = require('../organizations/organization.service');
const catalogs = require('./catalog.service');

async function visibleOrganizations(ctx) {
  let linked = [];
  if (ctx.role === 'insured') linked = await policies.listLinkedInsurers(ctx);
  else if (ctx.role === 'insurer_manager' && ctx.organizationId) linked = [ctx.organizationId];
  const active = await Promise.all(linked.map((id) => organizations.getActiveOrganization(id)));
  return linked.filter((_, index) => active[index]);
}

const listVisible = async (ctx, catalogCode, filter) =>
  catalogs.listActive(catalogCode, await visibleOrganizations(ctx), filter);

module.exports = { listVisible };
