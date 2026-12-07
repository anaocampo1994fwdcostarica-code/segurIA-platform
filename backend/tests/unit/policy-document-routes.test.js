jest.mock('../../src/middlewares/require-auth', () => () => (_req, _res, next) => next());
jest.mock('../../src/middlewares/require-role', () => ({
  requireRole: () => (_req, _res, next) => next(),
  requireActiveOrganization: () => (_req, _res, next) => next(),
}));
jest.mock('../../src/shared/access/access-context', () => ({
  attachAccessContext: () => (req, _res, next) => {
    req.accessContext = { userId: 'synthetic-user', role: 'insured', organizationId: null };
    next();
  },
}));
jest.mock('../../src/modules/document-management/document.service', () => ({
  list: jest.fn(),
  upload: jest.fn(),
  download: jest.fn(),
}));
jest.mock('../../src/modules/insurance-policies/policy.service', () => ({
  list: jest.fn(),
  create: jest.fn(),
  get: jest.fn(),
  addVersion: jest.fn(),
  confirmVersion: jest.fn(),
  readVersionDocument: jest.fn(),
  listProducts: jest.fn(),
  createProduct: jest.fn(),
  addProductTerms: jest.fn(),
  publishProductTerms: jest.fn(),
  readProductTerms: jest.fn(),
}));

const express = require('express');
const request = require('supertest');
const documents = require('../../src/modules/document-management/document.service');
const policies = require('../../src/modules/insurance-policies/policy.service');
const documentRouter = require('../../src/modules/document-management/document.routes');
const policyRouter = require('../../src/modules/insurance-policies/policy.routes');
const { catalogRouter, organizationRouter } = require('../../src/modules/insurance-policies/product.routes');

const policyId = '123e4567-e89b-42d3-a456-426614174000';
const versionId = '123e4567-e89b-42d3-a456-426614174001';
const productId = '123e4567-e89b-42d3-a456-426614174002';
const pdf = Buffer.from('%PDF-1.7 synthetic route fixture');
const app = express();
app.use(express.json());
app.use('/api/documents', documentRouter);
app.use('/api/policies', policyRouter);
app.use('/api/insurance-products', catalogRouter);
app.use('/api/organizations/current/insurance-products', organizationRouter);
app.use((error, _req, res, next) => {
  void next;
  return res.status(error.status || 500).json({ error: error.code || 'ERROR' });
});

beforeEach(() => {
  jest.clearAllMocks();
  documents.list.mockResolvedValue([]);
  documents.upload.mockResolvedValue({ id: 'doc' });
  documents.download.mockResolvedValue({ buffer: pdf, filename: 'synthetic.pdf' });
  policies.list.mockResolvedValue([]);
  policies.create.mockResolvedValue({ id: policyId });
  policies.get.mockResolvedValue({ id: policyId });
  policies.addVersion.mockResolvedValue({ id: versionId });
  policies.confirmVersion.mockResolvedValue({ id: versionId, status: 'active' });
  policies.readVersionDocument.mockResolvedValue({ buffer: pdf, filename: 'policy.pdf' });
  policies.listProducts.mockResolvedValue([]);
  policies.createProduct.mockResolvedValue({ id: productId });
  policies.addProductTerms.mockResolvedValue({ id: versionId });
  policies.publishProductTerms.mockResolvedValue({ id: versionId, status: 'active' });
  policies.readProductTerms.mockResolvedValue({ buffer: pdf, filename: 'terms.pdf' });
});

describe('protected policy and document routes', () => {
  test('lists and uploads documents and returns a protected PDF with no-store headers', async () => {
    await request(app).get('/api/documents').expect(200, { documents: [] });
    await request(app)
      .post('/api/documents')
      .field('category', 'personal_private')
      .attach('file', pdf, { filename: 'synthetic.pdf', contentType: 'application/pdf' })
      .expect(201);
    expect(documents.upload).toHaveBeenCalledWith(expect.any(Object), {
      category: 'personal_private',
      file: expect.objectContaining({ mimetype: 'application/pdf' }),
    });
    const response = await request(app).get(`/api/documents/${policyId}/content`).expect(200);
    expect(response.headers['content-type']).toContain('application/pdf');
    expect(response.headers['cache-control']).toBe('no-store');
    await request(app).get('/api/documents/not-a-uuid/content').expect(404, { error: 'NOT_FOUND' });
    documents.download.mockRejectedValueOnce(Object.assign(new Error('synthetic'), { status: 404, code: 'NOT_FOUND' }));
    await request(app).get(`/api/documents/${policyId}/content`).expect(404, { error: 'NOT_FOUND' });
  });

  test('covers policy list, create, detail, version, confirmation and PDF handlers', async () => {
    await request(app).get('/api/policies').expect(200, { policies: [] });
    await request(app)
      .post('/api/policies')
      .field('policyType', 'medical')
      .field('policyNumber', 'SYNTHETIC-01')
      .attach('file', pdf, { filename: 'policy.pdf', contentType: 'application/pdf' })
      .expect(201);
    await request(app)
      .get(`/api/policies/${policyId}`)
      .expect(200, { policy: { id: policyId } });
    await request(app)
      .post(`/api/policies/${policyId}/versions`)
      .field('effectiveFrom', '2026-12-01')
      .attach('file', pdf, { filename: 'version.pdf', contentType: 'application/pdf' })
      .expect(201);
    await request(app).post(`/api/policies/${policyId}/versions/${versionId}/confirm`).expect(200);
    const response = await request(app).get(`/api/policies/${policyId}/versions/${versionId}/content`).expect(200);
    expect(response.headers['content-security-policy']).toContain('sandbox');
    await request(app).post('/api/policies/not-a-uuid/versions').expect(404);
    await request(app).get('/api/policies/not-a-uuid').expect(404, { error: 'NOT_FOUND' });
    await request(app).get(`/api/policies/${policyId}/versions/not-a-uuid/content`).expect(404, { error: 'NOT_FOUND' });
    expect(policies.addVersion).toHaveBeenCalledWith(expect.any(Object), policyId, '2026-12-01', expect.any(Object));
  });

  test('lists products, creates manager products and handles terms lifecycle/content', async () => {
    await request(app).get('/api/insurance-products').expect(200, { products: [] });
    await request(app).get('/api/organizations/current/insurance-products').expect(200, { products: [] });
    await request(app).post('/api/organizations/current/insurance-products').send({ name: 'synthetic' }).expect(201);
    await request(app)
      .post(`/api/organizations/current/insurance-products/${productId}/terms`)
      .field('effectiveFrom', '2026-12-01')
      .attach('file', pdf, { filename: 'terms.pdf', contentType: 'application/pdf' })
      .expect(201);
    await request(app)
      .post(`/api/organizations/current/insurance-products/${productId}/terms/${versionId}/publish`)
      .expect(200);
    const response = await request(app)
      .get(`/api/insurance-products/${productId}/terms/${versionId}/content`)
      .expect(200);
    expect(response.headers['content-disposition']).toContain('terms.pdf');
    await request(app)
      .post('/api/organizations/current/insurance-products/not-a-uuid/terms')
      .field('effectiveFrom', '2026-12-01')
      .attach('file', pdf, { filename: 'terms.pdf', contentType: 'application/pdf' })
      .expect(404);
    await request(app)
      .post(`/api/organizations/current/insurance-products/${productId}/terms/not-a-uuid/publish`)
      .expect(404, { error: 'NOT_FOUND' });
    await request(app).get('/api/insurance-products/not-a-uuid/terms/also-invalid/content').expect(404, {
      error: 'NOT_FOUND',
    });
  });

  test('rejects unexpected multipart fields and malformed multipart bodies', async () => {
    await request(app)
      .post('/api/documents')
      .attach('unexpected', pdf, { filename: 'x.pdf', contentType: 'application/pdf' })
      .expect(400, { error: 'INVALID_UPLOAD' });
    await request(app)
      .post('/api/policies')
      .attach('unexpected', pdf, { filename: 'x.pdf', contentType: 'application/pdf' })
      .expect(400, { error: 'INVALID_UPLOAD' });
    await request(app)
      .post(`/api/organizations/current/insurance-products/${productId}/terms`)
      .attach('unexpected', pdf, { filename: 'x.pdf', contentType: 'application/pdf' })
      .expect(400, { error: 'INVALID_UPLOAD' });
    await request(app)
      .post(`/api/organizations/current/insurance-products/${productId}/terms`)
      .field('effectiveFrom', '2026/12/01')
      .attach('file', pdf, { filename: 'x.pdf', contentType: 'application/pdf' })
      .expect(201);
    policies.create.mockRejectedValueOnce(
      Object.assign(new Error('synthetic'), { status: 400, code: 'INVALID_POLICY' }),
    );
    await request(app).post('/api/policies').send({}).expect(400, { error: 'INVALID_POLICY' });
  });
});
