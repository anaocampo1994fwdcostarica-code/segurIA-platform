const TYPES = [
  ['6b824f3f-8d91-48c8-91c6-100000000001', 'claim_form', 'Formulario de reclamaciÃ³n', 10],
  ['6b824f3f-8d91-48c8-91c6-100000000002', 'preauthorization_form', 'Formulario de preautorizaciÃ³n', 20],
  ['6b824f3f-8d91-48c8-91c6-100000000003', 'authorization', 'AutorizaciÃ³n', 30],
  ['6b824f3f-8d91-48c8-91c6-100000000004', 'invoice', 'Factura', 40],
  ['6b824f3f-8d91-48c8-91c6-100000000005', 'prescription', 'Receta mÃ©dica', 50],
  ['6b824f3f-8d91-48c8-91c6-100000000006', 'payment_receipt', 'Comprobante de pago', 60],
  ['6b824f3f-8d91-48c8-91c6-100000000007', 'exam_results', 'Resultados de exÃ¡menes', 70],
  ['6b824f3f-8d91-48c8-91c6-100000000008', 'other', 'Otro documento', 80],
];

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql, options = {}) => queryInterface.sequelize.query(sql, { ...options, transaction });
      for (const [id, code, label, sortOrder] of TYPES) {
        await query(
          `INSERT INTO catalog_items (id, catalog_code, code, label, sort_order)
           VALUES (:id, 'document_type', :code, :label, :sortOrder)
           ON CONFLICT DO NOTHING`,
          { replacements: { id, code, label, sortOrder } },
        );
      }
      await queryInterface.addColumn(
        'claim_tracking_documents',
        'document_type_item_id',
        {
          type: Sequelize.UUID,
          allowNull: true,
          references: { model: 'catalog_items', key: 'id' },
          onDelete: 'RESTRICT',
          onUpdate: 'RESTRICT',
        },
        { transaction },
      );
      await queryInterface.addColumn(
        'claim_tracking_documents',
        'position',
        { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
        { transaction },
      );
      await query(
        'ALTER TABLE claim_tracking_documents ADD CONSTRAINT claim_tracking_documents_position_ck CHECK (position BETWEEN 0 AND 10000)',
      );
      await queryInterface.addColumn(
        'claim_tracking_documents',
        'included_in_expedient',
        { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
        { transaction },
      );
      await query(`CREATE TABLE claim_expedient_versions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        claim_tracking_id UUID NOT NULL,
        user_id UUID NOT NULL,
        document_id UUID NOT NULL UNIQUE,
        version_number INTEGER NOT NULL CHECK (version_number > 0),
        generation_key UUID NOT NULL,
        manifest JSONB NOT NULL,
        sha256 CHAR(64) NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT claim_expedient_version_number_uk UNIQUE (claim_tracking_id, version_number),
        CONSTRAINT claim_expedient_generation_key_uk UNIQUE (claim_tracking_id, generation_key),
        CONSTRAINT claim_expedient_claim_owner_fk FOREIGN KEY (claim_tracking_id, user_id)
          REFERENCES claim_trackings(id, user_id) ON DELETE RESTRICT,
        CONSTRAINT claim_expedient_document_owner_fk FOREIGN KEY (document_id, user_id)
          REFERENCES documents(id, owner_user_id) ON DELETE RESTRICT
      )`);
      await query('CREATE INDEX claim_expedient_owner_created_idx ON claim_expedient_versions (user_id, created_at DESC)');
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql, options = {}) => queryInterface.sequelize.query(sql, { ...options, transaction });
      const [versions] = await query('SELECT 1 FROM claim_expedient_versions LIMIT 1');
      const [references] = await query(
        'SELECT 1 FROM claim_tracking_documents WHERE document_type_item_id IS NOT NULL LIMIT 1',
      );
      if (versions.length || references.length)
        throw new Error('No se revierte: hay expedientes generados o documentos clasificados');
      await query('DROP TABLE claim_expedient_versions');
      await query('ALTER TABLE claim_tracking_documents DROP CONSTRAINT claim_tracking_documents_position_ck');
      await queryInterface.removeColumn('claim_tracking_documents', 'included_in_expedient', { transaction });
      await queryInterface.removeColumn('claim_tracking_documents', 'position', { transaction });
      await queryInterface.removeColumn('claim_tracking_documents', 'document_type_item_id', { transaction });
      await query('DELETE FROM catalog_items WHERE id IN (:ids)', { replacements: { ids: TYPES.map(([id]) => id) } });
    });
  },
};
