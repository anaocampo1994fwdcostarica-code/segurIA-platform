// No se infieren vínculos históricos: los documentos anteriores permanecen sin verificar.
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        `
        CREATE UNIQUE INDEX claim_requirements_id_claim_uk ON claim_requirements (id, claim_tracking_id);
        CREATE UNIQUE INDEX claim_tracking_documents_claim_document_uk ON claim_tracking_documents (claim_tracking_id, document_id);
        CREATE TABLE claim_requirement_evidence (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          claim_tracking_id UUID NOT NULL,
          requirement_id UUID NOT NULL,
          document_id UUID NOT NULL,
          user_id UUID NOT NULL,
          review_status VARCHAR(32) NOT NULL DEFAULT 'associated'
            CHECK (review_status IN ('associated','pending_review','insufficient','inconsistent','sufficient_orientative','retired','not_applicable')),
          evidence_note VARCHAR(1000),
          reviewed_at TIMESTAMPTZ,
          retired_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          CONSTRAINT claim_requirement_evidence_pair_uk UNIQUE (requirement_id, document_id),
          CONSTRAINT claim_requirement_evidence_claim_owner_fk FOREIGN KEY (claim_tracking_id, user_id)
            REFERENCES claim_trackings(id, user_id) ON DELETE RESTRICT,
          CONSTRAINT claim_requirement_evidence_requirement_fk FOREIGN KEY (requirement_id, claim_tracking_id)
            REFERENCES claim_requirements(id, claim_tracking_id) ON DELETE RESTRICT,
          CONSTRAINT claim_requirement_evidence_document_owner_fk FOREIGN KEY (document_id, user_id)
            REFERENCES documents(id, owner_user_id) ON DELETE RESTRICT,
          CONSTRAINT claim_requirement_evidence_review_ck CHECK
            ((review_status IN ('associated','pending_review','retired') AND reviewed_at IS NULL)
             OR (review_status IN ('insufficient','inconsistent','sufficient_orientative','not_applicable')
                 AND reviewed_at IS NOT NULL AND evidence_note IS NOT NULL))
        );
        CREATE INDEX claim_requirement_evidence_claim_idx ON claim_requirement_evidence (claim_tracking_id, requirement_id);
      `,
        { transaction },
      );
    });
  },
  async down() {
    throw new Error('No se revierte evidencia documental de trámites');
  },
};
