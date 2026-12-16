const { Op, QueryTypes, col, cast, where: sqlWhere } = require('sequelize');
const { AssistanceContact, AssistanceProvider } = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const { organizationScope, ownerScope } = require('../../shared/access/access-context');
const policies = require('../insurance-policies/policy.service');
const knowledge = require('../knowledge/knowledge.service');
const organizations = require('../organizations/organization.service');

const notFound = () => new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
const today = () => new Date().toISOString().slice(0, 10);
const invalid = () => new AppError(400, 'INVALID_ASSISTANCE_INPUT', 'Revise los datos de asistencia ingresados');

function serializeContact(row) {
  return {
    id: row.id,
    dataOrigin: row.dataOrigin,
    name: row.name,
    role: row.role,
    phone: row.phone,
    email: row.email,
    isActive: row.isActive,
    source: { name: row.sourceName, url: row.sourceUrl, updatedAt: row.sourceUpdatedAt, verifiedAt: row.verifiedAt },
  };
}

function serializeProvider(row, includeContacts = true) {
  return {
    id: row.id,
    dataOrigin: row.dataOrigin,
    organizationId: row.organizationId,
    name: row.name,
    category: row.category,
    policyType: row.policyType,
    details: row.details ?? {},
    specialty: row.specialty,
    services: row.services,
    location: row.location,
    serviceArea: row.serviceArea,
    visibility: row.visibility,
    status: row.status,
    effectiveFrom: row.effectiveFrom,
    effectiveUntil: row.effectiveUntil,
    source: {
      name: row.sourceName,
      url: row.sourceUrl,
      updatedAt: row.sourceUpdatedAt,
      verifiedAt: row.verifiedAt,
    },
    contacts: includeContacts ? (row.contacts ?? []).map(serializeContact) : undefined,
  };
}

const providerInclude = [{ model: AssistanceContact, as: 'contacts', where: { isActive: true }, required: false }];
// Se calcula al usarse: el módulo se puede cargar con los modelos simulados.
const legacyProviderAttributes = () =>
  Object.keys(AssistanceProvider.rawAttributes).filter((name) => !['policyType', 'details'].includes(name));
// Se consulta el esquema activo (current_schema()): en el demo las tablas viven en `seguria` y
// describeTable de Sequelize solo mira `public`, por lo que fallaba aunque las columnas existieran.
const hasMedicalColumns = async () => {
  const rows = await AssistanceProvider.sequelize.query(
    `SELECT column_name FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'assistance_providers'`,
    { type: QueryTypes.SELECT },
  );
  const names = new Set(rows.map((row) => row.column_name));
  return names.has('policy_type') && names.has('details');
};
const migrationPending = () =>
  new AppError(503, 'PROVIDER_SCHEMA_PENDING', 'La red de atención requiere actualizar el esquema de proveedores');

async function listPublicProviders(ctx, filter = {}) {
  ownerScope(ctx);
  const extended = await hasMedicalColumns();
  if (filter.policyType && !extended) throw migrationPending();
  const linked = filter.policyType
    ? [
        ...new Set(
          (await policies.list(ctx))
            .filter((policy) => policy.policyType === filter.policyType && policy.insurerOrganizationId)
            .map((policy) => policy.insurerOrganizationId),
        ),
      ]
    : await policies.listLinkedInsurers(ctx);
  const requested = filter.organizationId ? linked.filter((id) => id === filter.organizationId) : linked;
  // Una aseguradora desactivada deja de publicar su directorio.
  const active = await Promise.all(requested.map((id) => organizations.getActiveOrganization(id)));
  const where = {
    organizationId: { [Op.in]: requested.filter((_, index) => active[index]) },
    status: 'active',
    visibility: 'insured',
    effectiveFrom: { [Op.lte]: today() },
    [Op.and]: [
      { [Op.or]: [{ effectiveUntil: null }, { effectiveUntil: { [Op.gte]: today() } }] },
      ...(filter.q
        ? [
            {
              [Op.or]: [
                { name: { [Op.iLike]: `%${filter.q}%` } },
                { specialty: { [Op.iLike]: `%${filter.q}%` } },
                { serviceArea: { [Op.iLike]: `%${filter.q}%` } },
                { location: { [Op.iLike]: `%${filter.q}%` } },
                { category: { [Op.iLike]: `%${filter.q}%` } },
                sqlWhere(cast(col('services'), 'text'), { [Op.iLike]: `%${filter.q}%` }),
              ],
            },
          ]
        : []),
      // Los proveedores sin ramo se muestran, rotulados en pantalla como «ramo no especificado».
      ...(filter.policyType ? [{ [Op.or]: [{ policyType: filter.policyType }, { policyType: null }] }] : []),
    ],
    ...(filter.category && { category: filter.category }),
  };
  if (!where.organizationId[Op.in].length) return [];
  const rows = await AssistanceProvider.findAll({
    where,
    ...(!extended && { attributes: legacyProviderAttributes() }),
    include: providerInclude,
    order: [['name', 'ASC']],
    limit: 100,
  });
  return rows.map((row) => ({
    ...serializeProvider(row),
    organizationName: active.find((organization) => organization?.id === row.organizationId)?.name ?? null,
  }));
}

/**
 * HU-33: contactos de la aseguradora de UNA póliza propia (ajena → 404), con la misma regla de
 * publicación del directorio: organización activa, visibles al asegurado, vigentes y activos.
 */
async function contactsForPolicy(ctx, policyId) {
  ownerScope(ctx);
  const { insurerOrganizationId } = await policies.getOwnPolicyReference(ctx, policyId);
  // Sin aseguradora registrada no se muestra nada: sin filtro saldrían las de otras pólizas.
  if (!insurerOrganizationId) return [];
  const providers = await listPublicProviders(ctx, { organizationId: insurerOrganizationId });
  return providers.flatMap((provider) =>
    provider.contacts.map(({ id, dataOrigin, name, role, phone, email, source }) => ({
      id,
      dataOrigin,
      name,
      role,
      phone,
      email,
      providerName: provider.name,
      source,
    })),
  );
}

async function getAssistanceOverview(ctx, { policyType } = {}) {
  ownerScope(ctx);
  const ownPolicies = await policies.list(ctx);
  const selected = policyType ? ownPolicies.filter((item) => item.policyType === policyType) : ownPolicies;
  const guideTypes = policyType ? [policyType] : ['medical', 'auto', 'life', 'travel', 'home'];
  const guides = (await Promise.all(guideTypes.map((type) => knowledge.listVisible(ctx, { policyType: type })))).flat();
  const uniqueGuides = [
    ...new Map(
      guides
        .filter((article) => ['guide', 'procedure', 'article'].includes(article.articleType))
        .map((article) => [article.id, article]),
    ).values(),
  ];
  const linked = [...new Set(selected.map((item) => item.insurerOrganizationId).filter(Boolean))];
  const providers = await listPublicProviders(ctx, { organizationId: linked.length === 1 ? linked[0] : undefined });
  return {
    emergency: {
      country: 'CR',
      number: '911',
      instruction:
        'Ante una emergencia en Costa Rica, contacte primero al 911. SegurIA no es un servicio de emergencias ni despacha asistencia.',
    },
    policyTypes: ['medical', 'auto', 'life', 'travel', 'home'].map((type) => ({
      type,
      hasPolicy: selected.some((item) => item.policyType === type),
    })),
    policies: selected.map(({ id, policyType: type, insurerName, status }) => ({
      id,
      policyType: type,
      insurerName,
      status,
    })),
    guides: uniqueGuides,
    providers,
    limitations: [
      'La orientación es informativa: no diagnostica ni garantiza coberturas.',
      'Contactos y proveedores solo se muestran con fuente y verificación institucional vigentes.',
    ],
  };
}

async function listManaged(ctx) {
  const organizationId = organizationScope(ctx).organizationId;
  const organization = await organizations.getActiveOrganization(organizationId);
  const extended = await hasMedicalColumns();
  const rows = await AssistanceProvider.findAll({
    where: { organizationId },
    ...(!extended && { attributes: legacyProviderAttributes() }),
    include: [{ model: AssistanceContact, as: 'contacts', required: false }],
    order: [['name', 'ASC']],
    limit: 200,
  });
  return rows.map((row) => ({ ...serializeProvider(row), organizationName: organization?.name ?? null }));
}

async function createProvider(ctx, input) {
  const { organizationId } = organizationScope(ctx);
  if (!(await hasMedicalColumns()) && (input.policyType || input.details)) throw migrationPending();
  const row = await AssistanceProvider.create({
    ...Object.fromEntries(Object.entries(input).filter(([key]) => key !== 'verificationConfirmed')),
    organizationId,
    verifiedAt: new Date(),
    verifiedByUserId: ctx.userId,
    status: 'active',
  });
  return serializeProvider(row, false);
}

async function updateProvider(ctx, providerId, input) {
  const { organizationId } = organizationScope(ctx);
  const extended = await hasMedicalColumns();
  if (!extended && ('policyType' in input || 'details' in input)) throw migrationPending();
  const row = await AssistanceProvider.findOne({
    where: { id: providerId, organizationId },
    ...(!extended && { attributes: legacyProviderAttributes() }),
  });
  if (!row) throw notFound();
  const { verificationConfirmed, ...changes } = input;
  const { effectiveFrom, effectiveUntil } = { ...row.get({ plain: true }), ...changes };
  if (effectiveUntil && effectiveUntil < effectiveFrom) throw invalid();
  await row.update({
    ...changes,
    ...(verificationConfirmed && { verifiedAt: new Date(), verifiedByUserId: ctx.userId }),
  });
  return serializeProvider(row, false);
}

async function createContact(ctx, providerId, input) {
  const { organizationId } = organizationScope(ctx);
  const extended = await hasMedicalColumns();
  const provider = await AssistanceProvider.findOne({
    where: { id: providerId, organizationId },
    ...(!extended && { attributes: legacyProviderAttributes() }),
  });
  if (!provider) throw notFound();
  const row = await AssistanceContact.create({
    ...Object.fromEntries(Object.entries(input).filter(([key]) => key !== 'verificationConfirmed')),
    providerId,
    organizationId,
    dataOrigin: provider.dataOrigin,
    verifiedAt: new Date(),
    verifiedByUserId: ctx.userId,
    isActive: true,
  });
  return serializeContact(row);
}

async function updateContact(ctx, providerId, contactId, input) {
  const { organizationId } = organizationScope(ctx);
  const row = await AssistanceContact.findOne({ where: { id: contactId, providerId, organizationId } });
  if (!row) throw notFound();
  const { verificationConfirmed, ...changes } = input;
  const { phone, email } = { ...row.get({ plain: true }), ...changes };
  if (!phone && !email) throw invalid();
  await row.update({
    ...changes,
    ...(verificationConfirmed && { verifiedAt: new Date(), verifiedByUserId: ctx.userId }),
  });
  return serializeContact(row);
}

module.exports = {
  contactsForPolicy,
  createContact,
  createProvider,
  getAssistanceOverview,
  listManaged,
  listPublicProviders,
  updateContact,
  updateProvider,
};
