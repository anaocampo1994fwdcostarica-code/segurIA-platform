// El documento original de cada versión se conserva como fuente heredada sin atribuirle tipo contractual.
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      await query(`
        CREATE UNIQUE INDEX policies_id_owner_contract_uk ON policies (id, owner_user_id);
        CREATE UNIQUE INDEX documents_id_owner_contract_uk ON documents (id, owner_user_id);
        CREATE TABLE policy_contract_documents (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          policy_id UUID NOT NULL,
          owner_user_id UUID NOT NULL,
          document_id UUID NOT NULL,
          legacy_version_id UUID REFERENCES policy_versions(id) ON DELETE RESTRICT,
          document_type VARCHAR(40) NOT NULL CHECK (document_type IN
            ('unclassified','general_conditions','particular_conditions','individual_certificate',
             'contracted_benefits','policy_schedule','addendum','endorsement','renewal','annex','supplement')),
          version_label VARCHAR(80),
          issued_on DATE,
          effective_from DATE,
          effective_to DATE,
          incorporated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          source_type VARCHAR(24) NOT NULL CHECK (source_type IN ('legacy_version','holder_upload','holder_library')),
          extraction_status VARCHAR(24) NOT NULL DEFAULT 'pending',
          confirmation_status VARCHAR(24) NOT NULL DEFAULT 'unconfirmed'
            CHECK (confirmation_status IN ('unconfirmed','confirmed','superseded','rejected')),
          modifies_document_id UUID REFERENCES policy_contract_documents(id) ON DELETE RESTRICT,
          relation_note VARCHAR(1000),
          affected_clause_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          CONSTRAINT policy_contract_documents_policy_owner_fk FOREIGN KEY (policy_id, owner_user_id)
            REFERENCES policies(id, owner_user_id) ON DELETE RESTRICT,
          CONSTRAINT policy_contract_documents_document_owner_fk FOREIGN KEY (document_id, owner_user_id)
            REFERENCES documents(id, owner_user_id) ON DELETE RESTRICT,
          CONSTRAINT policy_contract_documents_dates_ck CHECK (effective_to IS NULL OR effective_from IS NULL OR effective_to >= effective_from),
          CONSTRAINT policy_contract_documents_pair_uk UNIQUE (policy_id, document_id),
          CONSTRAINT policy_contract_documents_legacy_uk UNIQUE (legacy_version_id)
        );
        CREATE INDEX policy_contract_documents_effective_idx ON policy_contract_documents
          (policy_id, effective_from, effective_to);
        INSERT INTO policy_contract_documents
          (policy_id, owner_user_id, document_id, legacy_version_id, document_type,
           effective_from, source_type, extraction_status, confirmation_status)
        SELECT v.policy_id, p.owner_user_id, v.document_id, v.id, 'unclassified',
               v.effective_from, 'legacy_version',
               CASE WHEN d.status = 'ready' THEN 'extracted' ELSE 'needs_review' END,
               CASE WHEN v.status = 'active' THEN 'confirmed'
                    WHEN v.status = 'superseded' THEN 'superseded' ELSE 'unconfirmed' END
        FROM policy_versions v
        JOIN policies p ON p.id = v.policy_id
        JOIN documents d ON d.id = v.document_id;
      `);
    });
  },
  async down() {
    throw new Error('No se revierten expedientes contractuales con datos');
  },
};
