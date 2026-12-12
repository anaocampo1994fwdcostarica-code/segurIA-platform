// ESLint 9 (configuración plana) del backend: JavaScript CommonJS en Node.js 24.
const path = require('node:path');
const js = require('@eslint/js');
const globals = require('globals');
const prettier = require('eslint-config-prettier');
const moduleBoundaries = require('./eslint-rules/module-boundaries');

module.exports = [
  { linterOptions: { reportUnusedDisableDirectives: 'off' } },
  { ignores: ['node_modules/', 'coverage/', 'storage/'] },

  js.configs.recommended,

  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'commonjs',
      globals: globals.node,
    },
    plugins: { seguria: { rules: { 'module-boundaries': moduleBoundaries } } },
    rules: {
      eqeqeq: ['error', 'always'],
      'no-var': 'error',
      'prefer-const': 'error',
      'seguria/module-boundaries': [
        'error',
        {
          srcDir: path.join(__dirname, 'src'),
          modelRegistry: 'database/models.js',
          // Módulo propietario de cada modelo del registro central.
          modelOwners: {
            Organization: 'organizations',
            OrganizationMembership: 'organizations',
            User: 'identity-access',
            UserRole: 'identity-access',
            LegalDocument: 'identity-access',
            LegalDocumentVersion: 'identity-access',
            UserConsent: 'identity-access',
            EmailVerificationToken: 'identity-access',
            AuthSession: 'identity-access',
            RefreshToken: 'identity-access',
            PasswordResetToken: 'identity-access',
            PrivacyRequest: 'identity-access',
            AuditLog: 'platform-administration',
            IntegrationLog: 'platform-administration',
            Document: 'document-management',
            DocumentProcessingJob: 'document-management',
            DocumentConsolidation: 'document-management',
            InsuranceProduct: 'insurance-policies',
            ProductTermsVersion: 'insurance-policies',
            Policy: 'insurance-policies',
            PolicyVersion: 'insurance-policies',
            PolicyContractDocument: 'insurance-policies',
            PolicyBenefit: 'insurance-policies',
            BenefitUsage: 'insurance-policies',
            PolicyContractClause: 'insurance-policies',
            ExtractedClause: 'insurance-policies',
            ClaimTracking: 'claims-tracking',
            ClaimTrackingStep: 'claims-tracking',
            ClaimRequirement: 'claims-tracking',
            ClaimRequirementEvidence: 'claims-tracking',
            ClaimReceipt: 'claims-tracking',
            ClaimTrackingDocument: 'claims-tracking',
            ClaimExpedientVersion: 'claims-tracking',
            PersonalExpense: 'insurance-finance',
            KnowledgeSource: 'knowledge',
            KnowledgeArticle: 'knowledge',
            AiInteraction: 'insurance-intelligence',
            AiCitation: 'insurance-intelligence',
            ChatConversation: 'insurance-intelligence',
            ChatMessage: 'insurance-intelligence',
            AgentRun: 'insurance-intelligence',
            AgentMemory: 'insurance-intelligence',
            AgentJob: 'insurance-intelligence',
            AgentResult: 'insurance-intelligence',
            Notification: 'notifications',
            NotificationPreference: 'notifications',
            AutomationRun: 'notifications',
            AssistanceProvider: 'assistance',
            AssistanceContact: 'assistance',
            CatalogItem: 'catalogs',
          },
        },
      ],
    },
  },

  {
    // Código de la aplicación: prohibido sincronizar el esquema desde Sequelize.
    // La estructura de la base SOLO cambia mediante migraciones versionadas.
    files: ['src/**/*.js'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.property.name='sync']",
          message: 'Prohibido sequelize.sync(): use migraciones (ADR 0005).',
        },
        {
          selector: "Property[key.name='force'][value.value=true]",
          message: 'Prohibido force: true (destructivo).',
        },
        {
          selector: "Property[key.name='alter'][value.value=true]",
          message: 'Prohibido alter: true (cambia el esquema sin migración).',
        },
      ],
    },
  },

  {
    // Los módulos de dominio no escriben en consola (los datos pueden ser personales).
    files: ['src/modules/**/*.js'],
    rules: { 'no-console': 'error' },
  },

  {
    files: ['tests/**/*.js'],
    languageOptions: { globals: { ...globals.node, ...globals.jest } },
  },

  // Siempre al final: desactiva las reglas de estilo que corresponden a Prettier.
  prettier,
];
