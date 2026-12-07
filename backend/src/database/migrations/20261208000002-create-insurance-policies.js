// M02: catálogo institucional, pólizas propias y versiones originales inmutables.
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.createTable(
        'insurance_products',
        {
          id: {
            type: Sequelize.UUID,
            primaryKey: true,
            allowNull: false,
            defaultValue: Sequelize.literal('gen_random_uuid()'),
          },
          organization_id: { type: Sequelize.UUID, allowNull: false },
          policy_type: { type: Sequelize.STRING(20), allowNull: false },
          name: { type: Sequelize.STRING(150), allowNull: false },
          product_code: { type: Sequelize.STRING(60), allowNull: false },
          is_active: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
          created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
          updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
        },
        { transaction },
      );
      await queryInterface.addConstraint('insurance_products', {
        type: 'check',
        fields: ['policy_type'],
        where: { policy_type: ['medical', 'auto', 'life', 'travel', 'home'] },
        name: 'insurance_products_type_ck',
        transaction,
      });
      await queryInterface.addConstraint('insurance_products', {
        type: 'unique',
        fields: ['id', 'organization_id'],
        name: 'insurance_products_id_org_uk',
        transaction,
      });
      await queryInterface.addConstraint('insurance_products', {
        type: 'unique',
        fields: ['organization_id', 'product_code'],
        name: 'insurance_products_org_code_uk',
        transaction,
      });
      await queryInterface.addConstraint('insurance_products', {
        type: 'foreign key',
        fields: ['organization_id'],
        references: { table: 'organizations', field: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
        name: 'insurance_products_org_fk',
        transaction,
      });
      await queryInterface.addIndex('insurance_products', ['organization_id', 'is_active'], {
        name: 'insurance_products_org_active_idx',
        transaction,
      });

      await queryInterface.createTable(
        'product_terms_versions',
        {
          id: {
            type: Sequelize.UUID,
            primaryKey: true,
            allowNull: false,
            defaultValue: Sequelize.literal('gen_random_uuid()'),
          },
          insurance_product_id: { type: Sequelize.UUID, allowNull: false },
          version_number: { type: Sequelize.INTEGER, allowNull: false },
          document_id: { type: Sequelize.UUID, allowNull: false },
          effective_from: { type: Sequelize.DATEONLY, allowNull: false },
          status: { type: Sequelize.STRING(16), allowNull: false, defaultValue: 'draft' },
          created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
          updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
        },
        { transaction },
      );
      await queryInterface.addConstraint('product_terms_versions', {
        type: 'unique',
        fields: ['insurance_product_id', 'version_number'],
        name: 'product_terms_version_uk',
        transaction,
      });
      await queryInterface.addConstraint('product_terms_versions', {
        type: 'check',
        fields: ['status'],
        where: { status: ['draft', 'active', 'superseded'] },
        name: 'product_terms_status_ck',
        transaction,
      });
      await queryInterface.addConstraint('product_terms_versions', {
        type: 'foreign key',
        fields: ['insurance_product_id'],
        references: { table: 'insurance_products', field: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
        name: 'product_terms_product_fk',
        transaction,
      });
      await queryInterface.addConstraint('product_terms_versions', {
        type: 'foreign key',
        fields: ['document_id'],
        references: { table: 'documents', field: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
        name: 'product_terms_document_fk',
        transaction,
      });

      await queryInterface.createTable(
        'policies',
        {
          id: {
            type: Sequelize.UUID,
            primaryKey: true,
            allowNull: false,
            defaultValue: Sequelize.literal('gen_random_uuid()'),
          },
          owner_user_id: { type: Sequelize.UUID, allowNull: false },
          insurer_organization_id: { type: Sequelize.UUID, allowNull: true },
          insurance_product_id: { type: Sequelize.UUID, allowNull: true },
          policy_type: { type: Sequelize.STRING(20), allowNull: false },
          policy_number_encrypted: { type: Sequelize.TEXT, allowNull: false },
          policy_number_hash: { type: Sequelize.STRING(64), allowNull: false },
          start_date: { type: Sequelize.DATEONLY, allowNull: true },
          end_date: { type: Sequelize.DATEONLY, allowNull: true },
          renewal_date: { type: Sequelize.DATEONLY, allowNull: true },
          premium_amount: { type: Sequelize.DECIMAL(12, 2), allowNull: true },
          currency: { type: Sequelize.STRING(3), allowNull: true },
          payment_frequency: { type: Sequelize.STRING(20), allowNull: true },
          notes: { type: Sequelize.STRING(1000), allowNull: true },
          created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
          updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
        },
        { transaction },
      );
      await queryInterface.addConstraint('policies', {
        type: 'check',
        fields: ['policy_type'],
        where: { policy_type: ['medical', 'auto', 'life', 'travel', 'home'] },
        name: 'policies_type_ck',
        transaction,
      });
      await queryInterface.addConstraint('policies', {
        type: 'check',
        fields: ['insurance_product_id', 'insurer_organization_id'],
        where: Sequelize.literal(
          '(insurance_product_id IS NULL AND insurer_organization_id IS NULL) OR (insurance_product_id IS NOT NULL AND insurer_organization_id IS NOT NULL)',
        ),
        name: 'policies_product_pair_ck',
        transaction,
      });
      await queryInterface.addConstraint('policies', {
        type: 'check',
        fields: ['premium_amount'],
        where: { premium_amount: { [Sequelize.Op.gte]: 0 } },
        name: 'policies_premium_ck',
        transaction,
      });
      await queryInterface.addConstraint('policies', {
        type: 'check',
        fields: ['currency'],
        where: Sequelize.literal("currency IS NULL OR currency IN ('CRC','USD')"),
        name: 'policies_currency_ck',
        transaction,
      });
      await queryInterface.addConstraint('policies', {
        type: 'foreign key',
        fields: ['owner_user_id'],
        references: { table: 'users', field: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
        name: 'policies_owner_fk',
        transaction,
      });
      await queryInterface.addConstraint('policies', {
        type: 'foreign key',
        fields: ['insurer_organization_id'],
        references: { table: 'organizations', field: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
        name: 'policies_insurer_fk',
        transaction,
      });
      await queryInterface.addConstraint('policies', {
        type: 'foreign key',
        fields: ['insurance_product_id', 'insurer_organization_id'],
        references: { table: 'insurance_products', fields: ['id', 'organization_id'] },
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
        name: 'policies_product_org_fk',
        transaction,
      });
      await queryInterface.addIndex('policies', ['owner_user_id', 'policy_type', 'created_at'], {
        name: 'policies_owner_type_idx',
        transaction,
      });
      await queryInterface.addIndex('policies', ['owner_user_id', 'insurer_organization_id', 'policy_number_hash'], {
        name: 'policies_owner_insurer_number_uk',
        unique: true,
        where: { insurer_organization_id: { [Sequelize.Op.ne]: null } },
        transaction,
      });
      await queryInterface.addIndex('policies', ['owner_user_id', 'policy_number_hash'], {
        name: 'policies_owner_unassigned_number_uk',
        unique: true,
        where: { insurer_organization_id: null },
        transaction,
      });

      await queryInterface.createTable(
        'policy_versions',
        {
          id: {
            type: Sequelize.UUID,
            primaryKey: true,
            allowNull: false,
            defaultValue: Sequelize.literal('gen_random_uuid()'),
          },
          policy_id: { type: Sequelize.UUID, allowNull: false },
          version_number: { type: Sequelize.INTEGER, allowNull: false },
          document_id: { type: Sequelize.UUID, allowNull: false },
          effective_from: { type: Sequelize.DATEONLY, allowNull: false },
          status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'pending_review' },
          created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
          updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('now()') },
        },
        { transaction },
      );
      await queryInterface.addConstraint('policy_versions', {
        type: 'unique',
        fields: ['policy_id', 'version_number'],
        name: 'policy_versions_number_uk',
        transaction,
      });
      await queryInterface.addConstraint('policy_versions', {
        type: 'check',
        fields: ['status'],
        where: { status: ['pending_review', 'active', 'superseded'] },
        name: 'policy_versions_status_ck',
        transaction,
      });
      await queryInterface.addConstraint('policy_versions', {
        type: 'foreign key',
        fields: ['policy_id'],
        references: { table: 'policies', field: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
        name: 'policy_versions_policy_fk',
        transaction,
      });
      await queryInterface.addConstraint('policy_versions', {
        type: 'foreign key',
        fields: ['document_id'],
        references: { table: 'documents', field: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
        name: 'policy_versions_document_fk',
        transaction,
      });
      await queryInterface.addIndex('policy_versions', ['policy_id', 'status'], {
        name: 'policy_versions_status_idx',
        transaction,
      });
    });
  },
  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.dropTable('policy_versions', { transaction });
      await queryInterface.dropTable('policies', { transaction });
      await queryInterface.dropTable('product_terms_versions', { transaction });
      await queryInterface.dropTable('insurance_products', { transaction });
    });
  },
};
