// Biblioteca "Mis documentos": nombre y categoría propios de cada documento privado y registro de
// los PDF consolidados. Solo aditiva: no modifica datos existentes ni contratos previos.
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql, options = {}) => queryInterface.sequelize.query(sql, { ...options, transaction });
      // La clave foránea compuesta exige que documents ya tenga UNIQUE (id, owner_user_id).
      const [unique] = await query(
        `SELECT 1
           FROM pg_index i
           JOIN pg_class c ON c.oid = i.indrelid
          WHERE c.relname = 'documents' AND i.indisunique
            AND (SELECT array_agg(a.attname::text ORDER BY a.attname::text)
                   FROM pg_attribute a
                  WHERE a.attrelid = c.oid AND a.attnum = ANY (i.indkey)) = ARRAY['id', 'owner_user_id']
          LIMIT 1`,
      );
      if (!unique.length) throw new Error('documents no tiene UNIQUE (id, owner_user_id)');

      await query('ALTER TABLE documents ADD COLUMN display_name VARCHAR(120), ADD COLUMN doc_category VARCHAR(20)');
      await query(
        `ALTER TABLE documents
           ADD CONSTRAINT documents_display_name_ck
             CHECK (display_name IS NULL OR char_length(btrim(display_name)) BETWEEN 1 AND 120),
           ADD CONSTRAINT documents_doc_category_ck
             CHECK (doc_category IS NULL OR doc_category IN ('factura','informe','receta','resultado','otro','consolidado'))`,
      );
      await query(`CREATE TABLE document_consolidations (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL,
        document_id UUID NOT NULL UNIQUE,
        generation_key UUID NOT NULL,
        manifest JSONB NOT NULL,
        page_count INTEGER NOT NULL CHECK (page_count BETWEEN 1 AND 200),
        sha256 CHAR(64) NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT document_consolidations_generation_key_uk UNIQUE (user_id, generation_key),
        CONSTRAINT document_consolidations_document_owner_fk FOREIGN KEY (document_id, user_id)
          REFERENCES documents(id, owner_user_id) ON DELETE RESTRICT
      )`);
      await query(
        'CREATE INDEX document_consolidations_owner_created_idx ON document_consolidations (user_id, created_at DESC)',
      );
      await query(
        `CREATE INDEX documents_library_owner_created_idx ON documents (owner_user_id, created_at DESC)
          WHERE classification = 'personal_private'`,
      );
      await query(
        'CREATE INDEX IF NOT EXISTS claim_tracking_documents_document_idx ON claim_tracking_documents (document_id)',
      );
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql, options = {}) => queryInterface.sequelize.query(sql, { ...options, transaction });
      const [consolidations] = await query('SELECT 1 FROM document_consolidations LIMIT 1');
      const [named] = await query(
        'SELECT 1 FROM documents WHERE display_name IS NOT NULL OR doc_category IS NOT NULL LIMIT 1',
      );
      if (consolidations.length || named.length)
        throw new Error('No se revierte: hay documentos con nombre, categoría o consolidados');
      await query('DROP TABLE document_consolidations');
      await query('DROP INDEX IF EXISTS documents_library_owner_created_idx');
      await query(
        'ALTER TABLE documents DROP CONSTRAINT documents_display_name_ck, DROP CONSTRAINT documents_doc_category_ck',
      );
      await query('ALTER TABLE documents DROP COLUMN display_name, DROP COLUMN doc_category');
      // claim_tracking_documents_document_idx se conserva: pudo existir antes y es inocuo.
    });
  },
};
