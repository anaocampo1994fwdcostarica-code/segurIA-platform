const express = require('express');
const multer = require('multer');
const { z } = require('zod');
const requireAuth = require('../../middlewares/require-auth');
const { requireRole } = require('../../middlewares/require-role');
const { attachAccessContext } = require('../../shared/access/access-context');
const AppError = require('../../shared/errors/AppError');
const service = require('./policy.service');
const contractDocuments = require('./contract-document.service');
const contractResolution = require('./contract-resolution.service');
const benefits = require('./benefit.service');
const benefitUsages = require('./benefit-usage.service');
const contractClauses = require('./contract-clause.service');
const contractPolicyReader = require('../insurance-intelligence/contract-policy-reader.service');
const {
  benefit,
  createBenefitUsage,
  updateBenefitUsage,
  contractClause,
  contractDocument,
  confirmContractDocument,
  parseVersion,
  policyMetadata,
  policyInsurerLink,
} = require('./policy.schema');
const { MAX_BYTES } = require('../document-management/document-storage.service');
const jobs = require('../insurance-intelligence/agent-events.service');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1, fields: 16, parts: 18, fieldSize: 4096 },
});
const parseUpload = (req, res, next) =>
  upload.single('file')(req, res, (error) => {
    if (!error) return next();
    const tooLarge = error.code === 'LIMIT_FILE_SIZE';
    return next(
      new AppError(
        tooLarge ? 413 : 400,
        tooLarge ? 'FILE_TOO_LARGE' : 'INVALID_UPLOAD',
        tooLarge ? 'El PDF supera el límite de 15 MB' : 'La carga del documento no es válida',
      ),
    );
  });
const handle = (fn) => async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  try {
    return await fn(req, res);
  } catch (error) {
    return next(error);
  }
};
const id = (value) => {
  const parsed = z.string().uuid().safeParse(value);
  if (!parsed.success) throw new AppError(404, 'NOT_FOUND', 'Recurso no encontrado');
  return parsed.data;
};
router.use(requireAuth(), requireRole('insured'), attachAccessContext());
router.get(
  '/',
  handle(async (req, res) => res.json({ policies: await service.list(req.accessContext) })),
);
router.post(
  '/',
  parseUpload,
  handle(async (req, res) => {
    const policy = await service.create(req.accessContext, req.body, req.file);
    res.status(201).json({ policy });
  }),
);
router.get(
  '/:policyId',
  handle(async (req, res) => res.json({ policy: await service.get(req.accessContext, id(req.params.policyId)) })),
);
router.patch(
  '/:policyId/metadata',
  handle(async (req, res) => {
    const parsed = policyMetadata.safeParse(req.body);
    if (!parsed.success)
      throw new AppError(400, 'INVALID_POLICY_METADATA', 'Revise los datos administrativos de la póliza');
    return res.json({
      policy: await service.updateMetadata(req.accessContext, id(req.params.policyId), parsed.data),
    });
  }),
);
router.put(
  '/:policyId/insurer',
  handle(async (req, res) => {
    const parsed = policyInsurerLink.safeParse(req.body);
    if (!parsed.success)
      throw new AppError(
        400,
        'INVALID_POLICY_INSURER',
        'Seleccione la aseguradora y el producto, y acepte compartir el vínculo',
      );
    const policyId = id(req.params.policyId);
    await service.linkInsurer(req.accessContext, policyId, parsed.data);
    return res.json({ policy: await service.get(req.accessContext, policyId) });
  }),
);
router.delete(
  '/:policyId/insurer',
  handle(async (req, res) => {
    const policyId = id(req.params.policyId);
    await service.unlinkInsurer(req.accessContext, policyId);
    return res.json({ policy: await service.get(req.accessContext, policyId) });
  }),
);
router.get(
  '/:policyId/contract-documents',
  handle(async (req, res) =>
    res.json({ documents: await contractDocuments.list(req.accessContext, id(req.params.policyId)) }),
  ),
);
router.get(
  '/:policyId/contract-resolution',
  handle(async (req, res) =>
    res.json({
      resolution: await contractResolution.resolve(
        req.accessContext,
        id(req.params.policyId),
        String(req.query.asOf ?? ''),
      ),
    }),
  ),
);
router.get(
  '/:policyId/benefits',
  handle(async (req, res) => res.json({ benefits: await benefits.list(req.accessContext, id(req.params.policyId)) })),
);
router.get(
  '/:policyId/contract-clauses',
  handle(async (req, res) =>
    res.json({ clauses: await contractClauses.list(req.accessContext, id(req.params.policyId)) }),
  ),
);
router.get(
  '/:policyId/contract-clauses/resolution',
  handle(async (req, res) =>
    res.json(
      await contractClauses.resolveForDate(req.accessContext, id(req.params.policyId), String(req.query.asOf ?? '')),
    ),
  ),
);
router.post(
  '/:policyId/contract-clauses',
  handle(async (req, res) => {
    const parsed = contractClause.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'INVALID_CONTRACT_CLAUSE', 'Revise la cláusula y su cita');
    return res
      .status(201)
      .json({ clause: await contractClauses.add(req.accessContext, id(req.params.policyId), parsed.data) });
  }),
);
router.post(
  '/:policyId/contract-documents/analyze',
  handle(async (req, res) =>
    res.json(await contractPolicyReader.analyzeExpedient(req.accessContext, id(req.params.policyId))),
  ),
);
router.post(
  '/:policyId/contract-documents/:contractDocumentId/analyze',
  handle(async (req, res) =>
    res.json(
      await contractPolicyReader.analyze(req.accessContext, id(req.params.policyId), id(req.params.contractDocumentId)),
    ),
  ),
);
router.post(
  '/:policyId/contract-clauses/:contractClauseId/confirm',
  handle(async (req, res) =>
    res.json({
      clause: await contractClauses.confirmPolicyReaderCandidate(
        req.accessContext,
        id(req.params.policyId),
        id(req.params.contractClauseId),
      ),
    }),
  ),
);
router.get(
  '/:policyId/benefits/resolution',
  handle(async (req, res) =>
    res.json(await benefits.resolveForDate(req.accessContext, id(req.params.policyId), String(req.query.asOf ?? ''))),
  ),
);
router.get(
  '/:policyId/benefits/:benefitId/usages',
  handle(async (req, res) =>
    res.json({
      usages: await benefitUsages.list(req.accessContext, id(req.params.policyId), id(req.params.benefitId)),
    }),
  ),
);
router.post(
  '/:policyId/benefits/:benefitId/usages',
  handle(async (req, res) => {
    const parsed = createBenefitUsage.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'INVALID_BENEFIT_USAGE', 'Revise los datos de utilización');
    return res.status(201).json({
      usage: await benefitUsages.create(
        req.accessContext,
        id(req.params.policyId),
        id(req.params.benefitId),
        parsed.data,
      ),
    });
  }),
);
router.patch(
  '/:policyId/benefits/:benefitId/usages/:usageId',
  handle(async (req, res) => {
    const parsed = updateBenefitUsage.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'INVALID_BENEFIT_USAGE', 'Revise los datos de utilización');
    return res.json({
      usage: await benefitUsages.update(
        req.accessContext,
        id(req.params.policyId),
        id(req.params.benefitId),
        id(req.params.usageId),
        parsed.data,
      ),
    });
  }),
);
router.delete(
  '/:policyId/benefits/:benefitId/usages/:usageId',
  handle(async (req, res) => {
    await benefitUsages.remove(
      req.accessContext,
      id(req.params.policyId),
      id(req.params.benefitId),
      id(req.params.usageId),
    );
    return res.status(204).end();
  }),
);
router.post(
  '/:policyId/benefits',
  handle(async (req, res) => {
    const parsed = benefit.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'INVALID_BENEFIT', 'Revise el beneficio y su cita');
    return res
      .status(201)
      .json({ benefit: await benefits.add(req.accessContext, id(req.params.policyId), parsed.data) });
  }),
);
router.post(
  '/:policyId/contract-documents',
  parseUpload,
  handle(async (req, res) => {
    const parsed = contractDocument.safeParse(req.body);
    if (!parsed.success)
      throw new AppError(400, 'INVALID_CONTRACT_DOCUMENT', 'Revise el tipo y las fechas del documento');
    const document = await contractDocuments.add(req.accessContext, id(req.params.policyId), parsed.data, req.file);
    return res.status(201).json({ document });
  }),
);
router.post(
  '/:policyId/contract-documents/:contractDocumentId/confirm',
  handle(async (req, res) => {
    const parsed = confirmContractDocument.safeParse(req.body);
    if (!parsed.success) throw new AppError(400, 'INVALID_CONFIRMATION', 'Indique página y cita literal');
    return res.json({
      document: await contractDocuments.confirm(
        req.accessContext,
        id(req.params.policyId),
        id(req.params.contractDocumentId),
        parsed.data,
      ),
    });
  }),
);
router.post(
  '/:policyId/versions',
  parseUpload,
  handle(async (req, res) => {
    const effectiveFrom = parseVersion(req.body);
    const policyId = id(req.params.policyId);
    const version = await service.addVersion(req.accessContext, policyId, effectiveFrom, req.file);
    res.status(201).json({ version });
  }),
);
router.post(
  '/:policyId/versions/:versionId/confirm',
  handle(async (req, res) => {
    const policyId = id(req.params.policyId);
    const version = await service.confirmVersion(req.accessContext, policyId, id(req.params.versionId));
    await jobs.emitSafely(req.accessContext, 'analysis_confirmed', { policyId, versionId: version.id });
    res.json({ version });
  }),
);
router.get(
  '/:policyId/versions/:versionId/content',
  handle(async (req, res) => {
    const { buffer, filename } = await service.readVersionDocument(
      req.accessContext,
      id(req.params.policyId),
      id(req.params.versionId),
    );
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'no-store',
    });
    return res.send(buffer);
  }),
);

module.exports = router;
