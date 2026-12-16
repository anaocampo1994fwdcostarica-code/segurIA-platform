const { Op, UniqueConstraintError } = require('sequelize');
const {
  sequelize,
  InsuranceProduct,
  Policy,
  PolicyVersion,
  PolicyContractDocument,
  ProductTermsVersion,
} = require('../../database/models');
const AppError = require('../../shared/errors/AppError');
const { ownerScope } = require('../../shared/access/access-context');
const { encryptPolicyNumber, decryptPolicyNumber } = require('../../shared/crypto/policy-number-crypto');
const documents = require('../document-management/document.service');
const catalogs = require('../catalogs/catalog.service');
const agentOutbox = require('../insurance-intelligence/agent-outbox.service');
const organizations = require('../organizations/organization.service');
const audit = require('../platform-administration/audit.service');
const contractDocuments = require('./contract-document.service');
const { parseCreate } = require('./policy.schema');
const { parseCreateProduct, parseUpdateProduct } = require('./product.schema');

const missing = () => new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
const documentAttributes = ['id', 'category', 'originalFilename', 'sizeBytes', 'sha256', 'createdAt'];
const metadata = (document) => ({
  id: document.id,
  category: document.category,
  filename: document.originalFilename,
  sizeBytes: Number(document.sizeBytes),
  sha256: document.sha256,
  createdAt: document.createdAt,
});

async function validateInsurer({ insurerOrganizationId, insuranceProductId, policyType }, transaction) {
  if (!insurerOrganizationId) return;
  const org = await organizations.getActiveOrganization(insurerOrganizationId, { transaction });
  const product = await InsuranceProduct.findOne({
    where: { id: insuranceProductId, organizationId: insurerOrganizationId, policyType, isActive: true },
    attributes: ['id'],
    transaction,
  });
  if (!org || !product)
    throw new AppError(400, 'INVALID_INSURANCE_PRODUCT', 'El producto de seguro seleccionado no está disponible');
}

async function policyIncludes() {
  return [
    {
      association: Policy.associations.versions,
      separate: true,
      order: [['versionNumber', 'DESC']],
      include: [{ association: PolicyVersion.associations.document, attributes: documentAttributes }],
    },
  ];
}

async function serializeList(policy, version) {
  const insurer = policy.insurerOrganizationId
    ? await organizations.getOrganization(policy.insurerOrganizationId)
    : null;
  const product = policy.insuranceProductId
    ? await InsuranceProduct.findOne({
        where: { id: policy.insuranceProductId, organizationId: policy.insurerOrganizationId },
        attributes: ['name'],
      })
    : null;
  const number = policy.policyNumberEncrypted ? decryptPolicyNumber(policy.policyNumberEncrypted) : null;
  return {
    id: policy.id,
    policyType: policy.policyType,
    policyNumberMasked: number ? `••••${number.replace(/\D/g, '').slice(-4)}` : 'Sin confirmar',
    startDate: policy.startDate,
    endDate: policy.endDate,
    renewalDate: policy.renewalDate,
    insurerName: insurer?.name ?? null,
    insurerOrganizationId: policy.insurerOrganizationId ?? null,
    currency: policy.currency ?? null,
    productName: product?.name ?? null,
    status: version?.status ?? 'pending_review',
    currentVersion: version
      ? {
          id: version.id,
          versionNumber: version.versionNumber,
          effectiveFrom: version.effectiveFrom,
          status: version.status,
          document: metadata(version.document),
        }
      : null,
    createdAt: policy.createdAt,
  };
}

async function list(ctx) {
  const rows = await Policy.findAll({
    where: ownerScope(ctx, 'ownerUserId'),
    include: await policyIncludes(),
    order: [['createdAt', 'DESC']],
  });
  return Promise.all(rows.map((policy) => serializeList(policy, policy.versions?.[0])));
}

async function get(ctx, policyId) {
  const policy = await Policy.findOne({
    where: { id: policyId, ...ownerScope(ctx, 'ownerUserId') },
    include: await policyIncludes(),
  });
  if (!policy) throw missing();
  const summary = await serializeList(policy, policy.versions?.[0]);
  return {
    ...summary,
    policyNumber: policy.policyNumberEncrypted ? decryptPolicyNumber(policy.policyNumberEncrypted) : null,
    insurerOrganizationId: policy.insurerOrganizationId,
    insuranceProductId: policy.insuranceProductId,
    premiumAmount: policy.premiumAmount,
    currency: policy.currency,
    paymentFrequency: policy.paymentFrequency,
    notes: policy.notes,
    versions: policy.versions.map((version) => ({
      id: version.id,
      versionNumber: version.versionNumber,
      effectiveFrom: version.effectiveFrom,
      status: version.status,
      document: metadata(version.document),
    })),
    contractDocuments: await contractDocuments.list(ctx, policyId),
  };
}

async function updateMetadata(ctx, policyId, data) {
  const policy = await Policy.findOne({ where: { id: policyId, ...ownerScope(ctx, 'ownerUserId') } });
  if (!policy) throw missing();
  const updates = { ...data };
  if (Object.hasOwn(data, 'policyNumber')) {
    const encrypted = encryptPolicyNumber(data.policyNumber);
    updates.policyNumberEncrypted = encrypted.encrypted;
    updates.policyNumberHash = encrypted.hash;
    delete updates.policyNumber;
  }
  try {
    await policy.update(updates);
  } catch (error) {
    if (error instanceof UniqueConstraintError)
      throw new AppError(409, 'POLICY_NUMBER_EXISTS', 'Ya existe una póliza con ese número en su cuenta');
    throw error;
  }
  return get(ctx, policyId);
}

/**
 * Vínculo explícito con una aseguradora registrada. El consentimiento se valida en la ruta; aquí se
 * comprueba la póliza propia (404 si es ajena) y la aseguradora y el producto (400) y se audita en
 * la misma transacción, sin datos personales.
 */
async function linkInsurer(ctx, policyId, { insurerOrganizationId, insuranceProductId }) {
  try {
    await sequelize.transaction(async (transaction) => {
      const policy = await findOwnForLink(ctx, policyId, transaction);
      await validateInsurer({ insurerOrganizationId, insuranceProductId, policyType: policy.policyType }, transaction);
      const previous = policy.insurerOrganizationId;
      if (previous === insurerOrganizationId && policy.insuranceProductId === insuranceProductId) return;
      await policy.update({ insurerOrganizationId, insuranceProductId }, { transaction });
      // Cambiar de aseguradora retira el consentimiento dado a la anterior: queda registrado.
      if (previous && previous !== insurerOrganizationId)
        await audit.record(
          {
            action: 'policy.insurer_unlinked',
            resourceType: 'policy',
            resourceId: policy.id,
            organizationId: previous,
          },
          { transaction },
        );
      if (previous !== insurerOrganizationId)
        await audit.record(
          {
            action: 'policy.insurer_linked',
            resourceType: 'policy',
            resourceId: policy.id,
            organizationId: insurerOrganizationId,
          },
          { transaction },
        );
    });
  } catch (error) {
    throw numberConflict(error);
  }
}

/** Revoca el vínculo. Sin vínculo no hay nada que revocar ni auditar. */
async function unlinkInsurer(ctx, policyId) {
  try {
    await sequelize.transaction(async (transaction) => {
      const policy = await findOwnForLink(ctx, policyId, transaction);
      const previous = policy.insurerOrganizationId;
      if (!previous) return;
      await policy.update({ insurerOrganizationId: null, insuranceProductId: null }, { transaction });
      await audit.record(
        { action: 'policy.insurer_unlinked', resourceType: 'policy', resourceId: policy.id, organizationId: previous },
        { transaction },
      );
    });
  } catch (error) {
    throw numberConflict(error);
  }
}

// Fila bloqueada: un vínculo y una revocación simultáneos no pueden dejar el estado distinto de lo auditado.
async function findOwnForLink(ctx, policyId, transaction) {
  const policy = await Policy.findOne({
    where: { id: policyId, ...ownerScope(ctx, 'ownerUserId') },
    transaction,
    lock: transaction.LOCK?.UPDATE,
  });
  if (!policy) throw missing();
  return policy;
}

// Otra póliza propia con el mismo número ya ocupa esa combinación (con o sin aseguradora).
const numberConflict = (error) =>
  error instanceof UniqueConstraintError
    ? new AppError(409, 'POLICY_NUMBER_EXISTS', 'Ya existe una póliza con ese número en su cuenta')
    : error;

async function exportOwn(ctx) {
  const rows = await Policy.findAll({
    where: ownerScope(ctx, 'ownerUserId'),
    attributes: ['id'],
    order: [['createdAt', 'ASC']],
  });
  return Promise.all(rows.map((row) => get(ctx, row.id)));
}

async function create(ctx, body, file) {
  const parsed = parseCreate(body);
  if (!parsed.success || !file) throw new AppError(400, 'INVALID_POLICY', 'Revise los datos y adjunte un PDF válido');
  const data = parsed.data;
  const encrypted = data.policyNumber ? encryptPolicyNumber(data.policyNumber) : null;
  const prepared = await documents.preparePdf(file);
  try {
    return await sequelize.transaction(async (transaction) => {
      await validateInsurer(data, transaction);
      const document = await documents.createPolicyDocument(ctx, data.policyType, prepared, transaction);
      const policy = await Policy.create(
        {
          ownerUserId: ctx.userId,
          insurerOrganizationId: data.insurerOrganizationId || null,
          insuranceProductId: data.insuranceProductId || null,
          policyType: data.policyType,
          policyNumberEncrypted: encrypted?.encrypted ?? null,
          policyNumberHash: encrypted?.hash ?? null,
          startDate: data.startDate || null,
          endDate: data.endDate || null,
          renewalDate: data.renewalDate || null,
          premiumAmount: data.premiumAmount || null,
          currency: data.currency || null,
          paymentFrequency: data.paymentFrequency || null,
          notes: data.notes || null,
        },
        { transaction },
      );
      const version = await PolicyVersion.create(
        {
          policyId: policy.id,
          versionNumber: 1,
          documentId: document.id,
          effectiveFrom: data.startDate || null,
          status: 'pending_review',
        },
        { transaction },
      );
      await PolicyContractDocument.create(
        {
          policyId: policy.id,
          ownerUserId: ctx.userId,
          documentId: document.id,
          legacyVersionId: version.id,
          documentType: 'unclassified',
          effectiveFrom: version.effectiveFrom,
          sourceType: 'legacy_version',
          extractionStatus: prepared.pdf.status === 'succeeded' ? 'extracted' : prepared.pdf.status,
          confirmationStatus: 'unconfirmed',
        },
        { transaction },
      );
      return {
        id: policy.id,
        versionId: version.id,
        status: prepared.pdf.status === 'needs_review' ? 'needs_review' : 'pending_review',
        document: metadata(document),
      };
    });
  } catch (error) {
    await documents.removePreparedFile(prepared.key).catch(() => {});
    if (error.code === 'DUPLICATE_POLICY_DOCUMENT' && error.detalles?.documentId) {
      const existingVersion = await PolicyVersion.findOne({
        where: { documentId: error.detalles.documentId },
        attributes: ['id', 'policyId'],
        include: [
          {
            association: PolicyVersion.associations.policy,
            where: ownerScope(ctx, 'ownerUserId'),
            attributes: ['id'],
          },
        ],
      });
      if (existingVersion)
        throw new AppError(
          409,
          'DUPLICATE_POLICY_DOCUMENT',
          'Este documento ya está asociado a una póliza de su cuenta',
          {
            policyId: existingVersion.policyId,
            versionId: existingVersion.id,
          },
        );
    }
    throw error;
  }
}

async function addVersion(ctx, policyId, effectiveFrom, file) {
  if (!effectiveFrom || !file)
    throw new AppError(400, 'INVALID_POLICY_VERSION', 'Indique la fecha de vigencia y adjunte un PDF');
  const prepared = await documents.preparePdf(file);
  try {
    return await sequelize.transaction(async (transaction) => {
      const policy = await Policy.findOne({
        where: { id: policyId, ...ownerScope(ctx, 'ownerUserId') },
        lock: transaction.LOCK.UPDATE,
        transaction,
      });
      if (!policy) throw missing();
      const versions = await PolicyVersion.findAll({ where: { policyId }, attributes: ['versionNumber'], transaction });
      const document = await documents.createPolicyDocument(ctx, policy.policyType, prepared, transaction);
      const version = await PolicyVersion.create(
        {
          policyId,
          versionNumber: Math.max(0, ...versions.map((row) => row.versionNumber)) + 1,
          documentId: document.id,
          effectiveFrom,
          status: 'pending_review',
        },
        { transaction },
      );
      await PolicyContractDocument.create(
        {
          policyId,
          ownerUserId: ctx.userId,
          documentId: document.id,
          legacyVersionId: version.id,
          documentType: 'unclassified',
          effectiveFrom,
          sourceType: 'legacy_version',
          extractionStatus: prepared.pdf.status === 'succeeded' ? 'extracted' : prepared.pdf.status,
          confirmationStatus: 'unconfirmed',
        },
        { transaction },
      );
      return {
        id: version.id,
        versionNumber: version.versionNumber,
        status: prepared.pdf.status === 'needs_review' ? 'needs_review' : version.status,
      };
    });
  } catch (error) {
    await documents.removePreparedFile(prepared.key).catch(() => {});
    throw error;
  }
}

async function confirmVersion(ctx, policyId, versionId) {
  return sequelize.transaction(async (transaction) => {
    const policy = await Policy.findOne({
      where: { id: policyId, ...ownerScope(ctx, 'ownerUserId') },
      lock: transaction.LOCK.UPDATE,
      transaction,
    });
    const documentAssociation = PolicyVersion.associations.document;
    const jobAssociation = documentAssociation.target.associations.processingJob;
    const version = await PolicyVersion.findOne({
      where: { id: versionId, policyId },
      include: [{ association: documentAssociation, include: [{ association: jobAssociation }] }],
      transaction,
    });
    if (!policy || !version) throw missing();
    if (version.status !== 'pending_review')
      throw new AppError(409, 'INVALID_VERSION_TRANSITION', 'Esta versión ya no está pendiente de confirmación');
    if (version.document.processingJob.status !== 'succeeded')
      throw new AppError(409, 'DOCUMENT_NEEDS_REVIEW', 'El PDF necesita revisión antes de confirmar esta versión');
    await PolicyVersion.update({ status: 'superseded' }, { where: { policyId, status: 'active' }, transaction });
    await version.update({ status: 'active' }, { transaction });
    await PolicyContractDocument.update(
      { confirmationStatus: 'superseded' },
      {
        where: {
          policyId,
          ownerUserId: ctx.userId,
          confirmationStatus: 'confirmed',
          legacyVersionId: { [Op.ne]: null },
        },
        transaction,
      },
    );
    await PolicyContractDocument.update(
      { confirmationStatus: 'confirmed' },
      {
        where: { policyId, ownerUserId: ctx.userId, legacyVersionId: version.id },
        transaction,
      },
    );
    await agentOutbox.recordEvent(
      ctx,
      'analysis_confirmed',
      { policyId, versionId: version.id },
      { transaction, detail: { activatedAt: new Date().toISOString() } },
    );
    return { id: version.id, versionNumber: version.versionNumber, status: version.status };
  });
}

async function readVersionDocument(ctx, policyId, versionId) {
  const version = await PolicyVersion.findOne({
    where: { id: versionId, policyId },
    include: [
      { association: PolicyVersion.associations.policy, where: ownerScope(ctx, 'ownerUserId'), attributes: ['id'] },
      { association: PolicyVersion.associations.document, attributes: ['id'] },
    ],
  });
  if (!version) throw missing();
  return documents.readOwnPolicyDocument(ctx, version.document.id);
}

/** Versión propia de una póliza, con lo mínimo que necesitan los agentes. */
async function getOwnVersion(ctx, policyId, versionId) {
  const policy = await Policy.findOne({
    where: { id: policyId, ...ownerScope(ctx, 'ownerUserId') },
    attributes: ['id', 'policyType', 'insurerOrganizationId', 'insuranceProductId', 'policyNumberEncrypted'],
  });
  const version =
    policy &&
    (await PolicyVersion.findOne({
      where: { id: versionId, policyId },
      include: [{ association: PolicyVersion.associations.document, attributes: ['id'] }],
    }));
  if (!version) throw missing();
  return {
    policyId: policy.id,
    policyType: policy.policyType,
    insurerOrganizationId: policy.insurerOrganizationId,
    versionId: version.id,
    versionNumber: version.versionNumber,
    documentId: version.document.id,
    // Solo para redactarlo del texto antes de enviarlo; nunca se expone.
    policyNumber: policy.policyNumberEncrypted ? decryptPolicyNumber(policy.policyNumberEncrypted) : null,
  };
}

/**
 * Guarda el número leído del documento cuando la póliza no tiene ninguno, cifrado y con HMAC.
 * Nunca sustituye uno existente. Si el titular ya tiene otra póliza con ese número, queda sin él.
 */
async function setNumberIfMissing(ctx, policyId, number) {
  const encrypted = encryptPolicyNumber(number);
  try {
    const [changed] = await Policy.update(
      { policyNumberEncrypted: encrypted.encrypted, policyNumberHash: encrypted.hash },
      { where: { id: policyId, ...ownerScope(ctx, 'ownerUserId'), policyNumberEncrypted: null } },
    );
    return changed === 1;
  } catch (error) {
    if (error instanceof UniqueConstraintError) return false;
    throw error;
  }
}

/** Vigencia leída del PDF: solo se guarda si la póliza no tiene ninguna fecha registrada. */
async function setValidityIfMissing(ctx, policyId, { startDate, endDate }) {
  const [changed] = await Policy.update(
    { startDate, endDate },
    { where: { id: policyId, ...ownerScope(ctx, 'ownerUserId'), startDate: null, endDate: null } },
  );
  return changed === 1;
}

/** Metadatos mínimos de una póliza propia para asociar un seguimiento personal. */
async function getOwnPolicyReference(ctx, policyId) {
  const policy = await Policy.findOne({
    where: { id: policyId, ...ownerScope(ctx, 'ownerUserId') },
    attributes: ['id', 'policyType', 'currency', 'insurerOrganizationId'],
    include: [
      {
        association: Policy.associations.versions,
        where: { status: 'active' },
        required: false,
        attributes: ['id', 'versionNumber'],
        order: [['versionNumber', 'DESC']],
      },
    ],
  });
  if (!policy) throw missing();
  const activeVersion = policy.versions?.[0] ?? null;
  return {
    id: policy.id,
    policyType: policy.policyType,
    currency: policy.currency,
    insurerOrganizationId: policy.insurerOrganizationId,
    activeVersionId: activeVersion?.id ?? null,
    activeVersionNumber: activeVersion?.versionNumber ?? null,
  };
}

/** Aseguradoras vinculadas a las pólizas propias (visibilidad restringida de Knowledge). */
async function listLinkedInsurers(ctx) {
  const rows = await Policy.findAll({
    where: ownerScope(ctx, 'ownerUserId'),
    attributes: ['insurerOrganizationId'],
  });
  return [...new Set(rows.map((row) => row.insurerOrganizationId).filter(Boolean))];
}

/** Identificadores de las pólizas propias de una aseguradora (para filtrar seguimientos por aseguradora). */
async function listOwnPolicyIdsByInsurer(ctx, insurerOrganizationId) {
  const rows = await Policy.findAll({
    where: { ...ownerScope(ctx, 'ownerUserId'), insurerOrganizationId },
    attributes: ['id'],
  });
  return rows.map((row) => row.id);
}

async function listProducts(ctx) {
  let where;
  let insurerManager = false;
  if (ctx.role === 'insured') where = { isActive: true };
  else if (ctx.role === 'insurer_manager' && ctx.organizationId) {
    where = { organizationId: ctx.organizationId };
    insurerManager = true;
  } else throw missing();
  const products = await InsuranceProduct.findAll({
    where,
    include: [
      {
        association: InsuranceProduct.associations.termsVersions,
        separate: true,
        ...(insurerManager ? {} : { where: { status: 'active' } }),
        order: [['versionNumber', 'DESC']],
        include: [{ association: ProductTermsVersion.associations.document, attributes: documentAttributes }],
      },
    ],
    order: [['name', 'ASC']],
  });
  const categories = await catalogs.labelsFor(products.map((product) => product.categoryItemId));
  return Promise.all(
    products.map(async (product) => {
      const organization = await organizations.getOrganization(product.organizationId);
      return {
        id: product.id,
        organizationId: product.organizationId,
        organizationName: organization.name,
        policyType: product.policyType,
        name: product.name,
        productCode: product.productCode,
        category: categories.get(product.categoryItemId) ?? null,
        isActive: product.isActive,
        termsVersions: product.termsVersions.map((version) => ({
          id: version.id,
          versionNumber: version.versionNumber,
          effectiveFrom: version.effectiveFrom,
          status: version.status,
          document: metadata(version.document),
        })),
      };
    }),
  );
}

async function createProduct(ctx, body) {
  if (ctx.role !== 'insurer_manager' || !ctx.organizationId) throw missing();
  const data = parseCreateProduct(body);
  if (!data) throw new AppError(400, 'INVALID_INSURANCE_PRODUCT', 'Revise los datos del producto');
  if (!(await organizations.getActiveOrganization(ctx.organizationId))) throw missing();
  const category = data.categoryItemId
    ? await catalogs.assertUsableItem('product_category', ctx.organizationId, data.categoryItemId)
    : null;
  try {
    const row = await InsuranceProduct.create({ ...data, organizationId: ctx.organizationId, isActive: true });
    return {
      id: row.id,
      organizationId: row.organizationId,
      policyType: row.policyType,
      name: row.name,
      productCode: row.productCode,
      category,
      isActive: row.isActive,
    };
  } catch (error) {
    if (error instanceof UniqueConstraintError)
      throw new AppError(409, 'PRODUCT_CODE_EXISTS', 'Ya existe un producto con ese código en su organización');
    throw error;
  }
}

async function updateProduct(ctx, productId, body) {
  if (ctx.role !== 'insurer_manager' || !ctx.organizationId) throw missing();
  const data = parseUpdateProduct(body);
  if (!data) throw new AppError(400, 'INVALID_INSURANCE_PRODUCT', 'Revise los datos del producto');
  if (!(await organizations.getActiveOrganization(ctx.organizationId))) throw missing();
  // El filtro por organización de la sesión impide editar productos de otra aseguradora.
  const row = await InsuranceProduct.findOne({ where: { id: productId, organizationId: ctx.organizationId } });
  if (!row) throw missing();
  if (data.categoryItemId && data.categoryItemId !== row.categoryItemId)
    await catalogs.assertUsableItem('product_category', ctx.organizationId, data.categoryItemId);
  await row.update(data);
  const categories = await catalogs.labelsFor([row.categoryItemId]);
  return {
    id: row.id,
    organizationId: row.organizationId,
    policyType: row.policyType,
    name: row.name,
    productCode: row.productCode,
    category: categories.get(row.categoryItemId) ?? null,
    isActive: row.isActive,
  };
}

async function addProductTerms(ctx, productId, effectiveFrom, file) {
  if (ctx.role !== 'insurer_manager' || !ctx.organizationId) throw missing();
  if (!effectiveFrom || !file)
    throw new AppError(400, 'INVALID_PRODUCT_TERMS', 'Indique la vigencia y adjunte el PDF institucional');
  const prepared = await documents.preparePdf(file);
  try {
    return await sequelize.transaction(async (transaction) => {
      const product = await InsuranceProduct.findOne({
        where: { id: productId, organizationId: ctx.organizationId, isActive: true },
        lock: transaction.LOCK.UPDATE,
        transaction,
      });
      if (!product) throw missing();
      const versions = await ProductTermsVersion.findAll({
        where: { insuranceProductId: productId },
        attributes: ['versionNumber'],
        transaction,
      });
      const document = await documents.createInstitutionalDocument(ctx, prepared, transaction);
      const version = await ProductTermsVersion.create(
        {
          insuranceProductId: productId,
          versionNumber: Math.max(0, ...versions.map((row) => row.versionNumber)) + 1,
          documentId: document.id,
          effectiveFrom,
          status: 'draft',
        },
        { transaction },
      );
      return {
        id: version.id,
        versionNumber: version.versionNumber,
        effectiveFrom,
        status: version.status,
        document: metadata(document),
        needsReview: prepared.pdf.status === 'needs_review',
      };
    });
  } catch (error) {
    await documents.removePreparedFile(prepared.key).catch(() => {});
    throw error;
  }
}

async function publishProductTerms(ctx, productId, versionId) {
  if (ctx.role !== 'insurer_manager' || !ctx.organizationId) throw missing();
  return sequelize.transaction(async (transaction) => {
    const product = await InsuranceProduct.findOne({
      where: { id: productId, organizationId: ctx.organizationId, isActive: true },
      lock: transaction.LOCK.UPDATE,
      transaction,
    });
    const version = await ProductTermsVersion.findOne({
      where: { id: versionId, insuranceProductId: productId },
      include: [
        {
          association: ProductTermsVersion.associations.document,
          include: [{ association: ProductTermsVersion.associations.document.target.associations.processingJob }],
        },
      ],
      transaction,
    });
    if (!product || !version) throw missing();
    if (version.status !== 'draft')
      throw new AppError(409, 'INVALID_TERMS_TRANSITION', 'Esta versión ya no es un borrador');
    if (version.document.processingJob.status !== 'succeeded')
      throw new AppError(409, 'DOCUMENT_NEEDS_REVIEW', 'El PDF escaneado necesita revisión antes de publicarse');
    await ProductTermsVersion.update(
      { status: 'superseded' },
      { where: { insuranceProductId: productId, status: 'active' }, transaction },
    );
    await version.update({ status: 'active' }, { transaction });
    return { id: version.id, versionNumber: version.versionNumber, status: version.status };
  });
}

async function readProductTerms(ctx, productId, versionId) {
  if (!['insured', 'insurer_manager'].includes(ctx.role)) throw missing();
  const productWhere =
    ctx.role === 'insurer_manager'
      ? { id: productId, organizationId: ctx.organizationId }
      : { id: productId, isActive: true };
  const versionWhere = ctx.role === 'insured' ? { id: versionId, status: 'active' } : { id: versionId };
  const version = await ProductTermsVersion.findOne({
    where: { ...versionWhere, insuranceProductId: productId },
    include: [
      { association: ProductTermsVersion.associations.product, where: productWhere, attributes: ['id', 'isActive'] },
      { association: ProductTermsVersion.associations.document, attributes: ['id'] },
    ],
  });
  if (!version) throw missing();
  return documents.readInstitutionalDocument(ctx, version.document.id, {
    published: version.status === 'active' && version.product.isActive,
  });
}

// Selección de sistema para M12: solo identificadores, titular y fecha. Nunca en rutas de usuario.
async function listUpcomingRenewals({ from, to, afterId = null, limit }) {
  const range = { [Op.between]: [from, to] };
  const rows = await Policy.findAll({
    where: {
      [Op.or]: [{ renewalDate: range }, { renewalDate: null, endDate: range }],
      ...(afterId && { id: { [Op.gt]: afterId } }),
    },
    attributes: ['id', 'ownerUserId', 'renewalDate', 'endDate'],
    order: [['id', 'ASC']],
    limit,
  });
  return rows.map((row) => ({ id: row.id, userId: row.ownerUserId, date: row.renewalDate ?? row.endDate }));
}

/** De los identificadores dados, las pólizas que existen y son del titular. */
async function listOwnExistingIds(ctx, ids) {
  const rows = await Policy.findAll({ where: { id: ids, ...ownerScope(ctx, 'ownerUserId') }, attributes: ['id'] });
  return rows.map((row) => row.id);
}

/** Póliza y versión propias a las que pertenece cada documento (para enlazar avisos). */
async function listOwnVersionsByDocument(ctx, documentIds) {
  const rows = await PolicyVersion.findAll({
    where: { documentId: documentIds },
    attributes: ['id', 'policyId', 'documentId'],
    include: [
      {
        association: PolicyVersion.associations.policy,
        attributes: [],
        where: ownerScope(ctx, 'ownerUserId'),
        required: true,
      },
    ],
  });
  return rows.map((row) => ({ documentId: row.documentId, policyId: row.policyId, versionId: row.id }));
}

module.exports = {
  listOwnExistingIds,
  listOwnVersionsByDocument,
  listUpcomingRenewals,
  addProductTerms,
  addVersion,
  confirmVersion,
  create,
  createProduct,
  updateProduct,
  updateMetadata,
  linkInsurer,
  unlinkInsurer,
  get,
  exportOwn,
  getOwnVersion,
  getOwnPolicyReference,
  setNumberIfMissing,
  setValidityIfMissing,
  listOwnPolicyIdsByInsurer,
  list,
  listLinkedInsurers,
  listProducts,
  publishProductTerms,
  readProductTerms,
  readVersionDocument,
};

/** RF-17: borra pólizas, versiones y cláusulas extraídas (cascada). */
async function eraseOwn(userId, transaction) {
  for (const sql of [
    'DELETE FROM benefit_usages WHERE owner_user_id = :userId',
    'DELETE FROM policy_benefits WHERE owner_user_id = :userId',
    'DELETE FROM policy_contract_clauses WHERE owner_user_id = :userId',
    'DELETE FROM policy_contract_documents WHERE owner_user_id = :userId',
    'DELETE FROM policy_versions WHERE policy_id IN (SELECT id FROM policies WHERE owner_user_id = :userId)',
    'DELETE FROM policies WHERE owner_user_id = :userId',
  ]) {
    await sequelize.query(sql, { replacements: { userId }, transaction });
  }
}
module.exports.eraseOwn = eraseOwn;
