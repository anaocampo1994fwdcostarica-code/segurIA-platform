// M09: metadatos de documentos privados y trabajos acotados de validación PDF.
// No guarda texto extraído ni expone rutas físicas. down solo es válido en test/local controlado.
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable(
        'documents',
        {
          id: {
            type: Sequelize.UUID,
            primaryKey: true,
            allowNull: false,
            defaultValue: Sequelize.literal('gen_random_uuid()'),
          },
          classification: { type: Sequelize.STRING(32), allowNull: false },
          organization_id: { type: Sequelize.UUID, allowNull: true },
          owner_user_id: { type: Sequelize.UUID, allowNull: true },
          category: { type: Sequelize.STRING(32), allowNull: false },
          storage_key: { type: Sequelize.STRING(80), allowNull: false, unique: true },
          original_filename: { type: Sequelize.STRING(180), allowNull: false },
          mime_type: { type: Sequelize.STRING(80), allowNull: false },
          size_bytes: { type: Sequelize.BIGINT, allowNull: false },
          sha256: { type: Sequelize.STRING(64), allowNull: false },
          uploaded_by_user_id: { type: Sequelize.UUID, allowNull: false },
          status: { type: Sequelize.STRING(16), allowNull: false, defaultValue: 'ready' },
          created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
          updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
        },
        { transaction },
      );
      await queryInterface.addConstraint('documents', {
        type: 'check',
        fields: ['classification'],
        where: { classification: ['individual_policy', 'personal_private', 'institutional_document'] },
        name: 'documents_classification_ck',
        transaction,
      });
      await queryInterface.addConstraint('documents', {
        type: 'check',
        fields: ['category'],
        where: { category: ['medical', 'auto', 'life', 'travel', 'home', 'personal_private', 'institutional'] },
        name: 'documents_category_ck',
        transaction,
      });
      await queryInterface.addConstraint('documents', {
        type: 'check',
        fields: ['status'],
        where: { status: ['ready', 'processing', 'needs_review', 'failed'] },
        name: 'documents_status_ck',
        transaction,
      });
      await queryInterface.addConstraint('documents', {
        type: 'check',
        fields: ['size_bytes'],
        where: { size_bytes: { [Sequelize.Op.between]: [1, 15728640] } },
        name: 'documents_size_ck',
        transaction,
      });
      await queryInterface.addConstraint('documents', {
        type: 'check',
        fields: ['classification', 'organization_id', 'owner_user_id'],
        where: Sequelize.literal(
          "(classification = 'institutional_document' AND organization_id IS NOT NULL AND owner_user_id IS NULL) OR (classification IN ('individual_policy','personal_private') AND owner_user_id IS NOT NULL AND organization_id IS NULL)",
        ),
        name: 'documents_scope_ck',
        transaction,
      });
      for (const [field, table, name] of [
        ['organization_id', 'organizations', 'documents_organization_fk'],
        ['owner_user_id', 'users', 'documents_owner_fk'],
        ['uploaded_by_user_id', 'users', 'documents_uploader_fk'],
      ]) {
        await queryInterface.addConstraint('documents', {
          type: 'foreign key',
          fields: [field],
          references: { table, field: 'id' },
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
          name,
          transaction,
        });
      }
      await queryInterface.addIndex('documents', ['owner_user_id', 'category', 'created_at'], {
        name: 'documents_owner_category_idx',
        transaction,
      });
      await queryInterface.addIndex('documents', ['organization_id', 'category', 'created_at'], {
        name: 'documents_org_category_idx',
        transaction,
      });

      await queryInterface.createTable(
        'document_processing_jobs',
        {
          id: {
            type: Sequelize.UUID,
            primaryKey: true,
            allowNull: false,
            defaultValue: Sequelize.literal('gen_random_uuid()'),
          },
          document_id: { type: Sequelize.UUID, allowNull: false, unique: true },
          job_type: { type: Sequelize.STRING(30), allowNull: false, defaultValue: 'text_extraction' },
          status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'queued' },
          attempts: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
          page_count: { type: Sequelize.INTEGER, allowNull: true },
          character_count: { type: Sequelize.INTEGER, allowNull: true },
          last_error_code: { type: Sequelize.STRING(40), allowNull: true },
          next_retry_at: { type: Sequelize.DATE, allowNull: true },
          created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
          updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
        },
        { transaction },
      );
      await queryInterface.addConstraint('document_processing_jobs', {
        type: 'check',
        fields: ['job_type'],
        where: { job_type: ['text_extraction', 'policy_reading'] },
        name: 'document_jobs_type_ck',
        transaction,
      });
      await queryInterface.addConstraint('document_processing_jobs', {
        type: 'check',
        fields: ['status'],
        where: { status: ['queued', 'processing', 'succeeded', 'failed', 'needs_review'] },
        name: 'document_jobs_status_ck',
        transaction,
      });
      await queryInterface.addConstraint('document_processing_jobs', {
        type: 'check',
        fields: ['attempts'],
        where: { attempts: { [Sequelize.Op.between]: [0, 3] } },
        name: 'document_jobs_attempts_ck',
        transaction,
      });
      await queryInterface.addConstraint('document_processing_jobs', {
        type: 'foreign key',
        fields: ['document_id'],
        references: { table: 'documents', field: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
        name: 'document_jobs_document_fk',
        transaction,
      });
      await queryInterface.addIndex('document_processing_jobs', ['status', 'next_retry_at'], {
        name: 'document_jobs_queue_idx',
        transaction,
      });
    });
  },
  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.dropTable('document_processing_jobs', { transaction });
      await queryInterface.dropTable('documents', { transaction });
    });
  },
};
