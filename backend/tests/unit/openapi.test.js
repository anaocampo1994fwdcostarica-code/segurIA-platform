const fs = require('node:fs');
const path = require('node:path');

jest.mock('../../src/database/readiness', () => ({ isDatabaseReady: jest.fn() }));

const request = require('supertest');
const app = require('../../src/app');
const { isDatabaseReady } = require('../../src/database/readiness');
const { isDocumentationEnabled } = require('../../src/routes/docs');

const contractPath = path.resolve(__dirname, '../../openapi/seguria.openapi.json');

function readContract() {
  return JSON.parse(fs.readFileSync(contractPath, 'utf8'));
}

describe('contrato OpenAPI inicial', () => {
  test('es JSON válido y contiene la estructura OpenAPI 3.1 básica', () => {
    const contract = readContract();
    expect(contract.openapi).toBe('3.1.0');
    expect(contract.info.title).toBe('SegurIA API');
    expect(contract.paths).toEqual(
      expect.objectContaining({ '/api/health': expect.any(Object), '/api/ready': expect.any(Object) }),
    );
    expect(contract.components.schemas).toEqual(
      expect.objectContaining({
        HealthResponse: expect.any(Object),
        ReadyResponse: expect.any(Object),
        NotReadyResponse: expect.any(Object),
      }),
    );
  });

  test('documenta los endpoints públicos existentes', () => {
    const contract = readContract();
    expect(Object.keys(contract.paths).sort()).toEqual([
      '/api/account/profile',
      '/api/admin/ai-engine',
      '/api/admin/audit-logs',
      '/api/admin/automation-runs',
      '/api/admin/catalogs/{catalogCode}',
      '/api/admin/catalogs/{catalogCode}/{itemId}',
      '/api/admin/dashboard',
      '/api/admin/integrations',
      '/api/admin/integrations/events',
      '/api/admin/knowledge',
      '/api/admin/knowledge/{articleId}/publish',
      '/api/admin/organizations',
      '/api/admin/organizations/{organizationId}',
      '/api/admin/privacy-requests',
      '/api/admin/privacy-requests/{requestId}',
      '/api/admin/system-status',
      '/api/admin/users',
      '/api/admin/users/{userId}/access',
      '/api/ai/conversations',
      '/api/ai/conversations/{conversationId}',
      '/api/ai/conversations/{conversationId}/messages',
      '/api/ai/interactions',
      '/api/ai/memory',
      '/api/ai/memory/{memoryId}',
      '/api/ai/policies/{policyId}/versions/{versionId}/analysis',
      '/api/ai/policies/{policyId}/versions/{versionId}/analysis/confirm',
      '/api/ai/policies/{policyId}/versions/{versionId}/analysis/explanation',
      '/api/ai/policies/{policyId}/versions/{versionId}/analysis/refresh',
      '/api/ai/policies/{policyId}/versions/{versionId}/benefits',
      '/api/ai/policies/{policyId}/versions/{versionId}/coverage',
      '/api/ai/policies/{policyId}/versions/{versionId}/exclusions',
      '/api/ai/policies/{policyId}/versions/{versionId}/pages/{pageNumber}',
      '/api/assistance',
      '/api/auth/account/delete',
      '/api/auth/csrf',
      '/api/auth/forgot-password',
      '/api/auth/login',
      '/api/auth/logout',
      '/api/auth/me',
      '/api/auth/refresh',
      '/api/auth/register',
      '/api/auth/resend-verification',
      '/api/auth/reset-password',
      '/api/auth/verify-email',
      '/api/catalogs/{catalogCode}',
      '/api/claims',
      '/api/claims/summary',
      '/api/claims/{claimId}',
      '/api/claims/{claimId}/documents',
      '/api/claims/{claimId}/email-draft',
      '/api/claims/{claimId}/expedient',
      '/api/claims/{claimId}/expedient/documents/{documentId}',
      '/api/claims/{claimId}/expedient/files',
      '/api/claims/{claimId}/expedient/generate',
      '/api/claims/{claimId}/expedient/order',
      '/api/claims/{claimId}/expedient/preview',
      '/api/claims/{claimId}/insights',
      '/api/claims/{claimId}/insights/refresh',
      '/api/claims/{claimId}/receipts',
      '/api/claims/{claimId}/requirements/{requirementId}',
      '/api/claims/{claimId}/requirements/{requirementId}/documents/{documentId}',
      '/api/dashboard',
      '/api/document-library',
      '/api/document-library/consolidate',
      '/api/document-library/{documentId}',
      '/api/document-library/{documentId}/associate',
      '/api/documents',
      '/api/documents/insights',
      '/api/documents/{documentId}/content',
      '/api/finance/expenses',
      '/api/finance/insights',
      '/api/finance/policies/{policyId}/summary',
      '/api/finance/summary',
      '/api/health',
      '/api/insurance-products',
      '/api/insurance-products/{productId}/terms/{versionId}/content',
      '/api/internal/notifications/claim-deadlines',
      '/api/internal/notifications/policy-processing',
      '/api/internal/notifications/policy-renewals',
      '/api/knowledge',
      '/api/knowledge/{articleId}',
      '/api/legal-documents/registration',
      '/api/notifications',
      '/api/notifications/preferences',
      '/api/notifications/read-all',
      '/api/notifications/{notificationId}/read',
      '/api/organizations/current',
      '/api/organizations/current/business',
      '/api/organizations/current/catalogs/{catalogCode}',
      '/api/organizations/current/catalogs/{catalogCode}/{itemId}',
      '/api/organizations/current/insurance-products',
      '/api/organizations/current/insurance-products/{productId}',
      '/api/organizations/current/insurance-products/{productId}/terms',
      '/api/organizations/current/insurance-products/{productId}/terms/{versionId}/publish',
      '/api/organizations/current/knowledge',
      '/api/organizations/current/knowledge/{articleId}/publish',
      '/api/organizations/current/providers',
      '/api/organizations/current/providers/{providerId}',
      '/api/organizations/current/providers/{providerId}/contacts',
      '/api/organizations/current/providers/{providerId}/contacts/{contactId}',
      '/api/organizations/{organizationId}',
      '/api/policies',
      '/api/policies/{policyId}',
      '/api/policies/{policyId}/benefits',
      '/api/policies/{policyId}/benefits/resolution',
      '/api/policies/{policyId}/benefits/{benefitId}/usages',
      '/api/policies/{policyId}/benefits/{benefitId}/usages/{usageId}',
      '/api/policies/{policyId}/contract-clauses',
      '/api/policies/{policyId}/contract-clauses/resolution',
      '/api/policies/{policyId}/contract-clauses/{contractClauseId}/confirm',
      '/api/policies/{policyId}/contract-documents',
      '/api/policies/{policyId}/contract-documents/analyze',
      '/api/policies/{policyId}/contract-documents/{contractDocumentId}/analyze',
      '/api/policies/{policyId}/contract-documents/{contractDocumentId}/confirm',
      '/api/policies/{policyId}/contract-resolution',
      '/api/policies/{policyId}/cost-calculations',
      '/api/policies/{policyId}/cost-calculations/{calculationId}/explanation',
      '/api/policies/{policyId}/cost-conditions',
      '/api/policies/{policyId}/cost-estimate',
      '/api/policies/{policyId}/cost-estimates',
      '/api/policies/{policyId}/cost-setup',
      '/api/policies/{policyId}/metadata',
      '/api/policies/{policyId}/preanalysis',
      '/api/policies/{policyId}/preanalysis-setup',
      '/api/policies/{policyId}/versions',
      '/api/policies/{policyId}/versions/{versionId}/confirm',
      '/api/policies/{policyId}/versions/{versionId}/content',
      '/api/policies/{policyId}/versions/{versionId}/insights',
      '/api/policies/{policyId}/versions/{versionId}/insights/refresh',
      '/api/privacy/consents',
      '/api/privacy/consents/ai_processing',
      '/api/privacy/consents/specific_consent',
      '/api/privacy/export',
      '/api/privacy/me',
      '/api/privacy/requests',
      '/api/privacy/requests/{requestId}/cancel',
      '/api/providers',
      '/api/public/catalogs/{catalogCode}',
      '/api/ready',
      '/api/webhooks/resend',
    ]);
    expect(Object.keys(contract.paths['/api/health'])).toEqual(['get']);
    expect(Object.keys(contract.paths['/api/ready'])).toEqual(['get']);
    expect(Object.keys(contract.paths['/api/auth/register'])).toEqual(['post']);
    expect(Object.keys(contract.paths['/api/legal-documents/registration'])).toEqual(['get']);
    expect(Object.keys(contract.paths['/api/auth/verify-email'])).toEqual(['post']);
    expect(Object.keys(contract.paths['/api/auth/resend-verification'])).toEqual(['post']);
  });

  test('las respuestas documentadas coinciden con la aplicación', async () => {
    const contract = readContract();
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body).toEqual(contract.paths['/api/health'].get.responses['200'].content['application/json'].example);

    isDatabaseReady.mockResolvedValueOnce(true);
    const ready = await request(app).get('/api/ready');
    expect(ready.status).toBe(200);
    expect(ready.body).toEqual(contract.paths['/api/ready'].get.responses['200'].content['application/json'].example);

    isDatabaseReady.mockResolvedValueOnce(false);
    const notReady = await request(app).get('/api/ready');
    expect(notReady.status).toBe(503);
    expect(notReady.body).toEqual(
      contract.paths['/api/ready'].get.responses['503'].content['application/json'].example,
    );
  });
});

describe('Swagger UI por entorno', () => {
  test('habilitado en desarrollo y pruebas, deshabilitado en producción', () => {
    expect(isDocumentationEnabled('development')).toBe(true);
    expect(isDocumentationEnabled('test')).toBe(true);
    expect(isDocumentationEnabled('production')).toBe(false);
  });

  test('la configuración no usa validador remoto ni persistencia de autorización', () => {
    const docsSource = require('node:fs').readFileSync(require.resolve('../../src/routes/docs'), 'utf8');
    expect(docsSource).toContain('validatorUrl: null');
    expect(docsSource).toContain('persistAuthorization: false');
  });
});
