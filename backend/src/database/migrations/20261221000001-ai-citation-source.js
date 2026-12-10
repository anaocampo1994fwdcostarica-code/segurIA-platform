// Registra la fuente de citas contractuales y beneficios sin perder las FKs heredadas.
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        `
        ALTER TABLE ai_citations
          DROP CONSTRAINT ai_citations_source_ck,
          ADD COLUMN source_type VARCHAR(24),
          ADD COLUMN source_id UUID,
          ADD CONSTRAINT ai_citations_source_type_ck CHECK (
            source_type IS NULL OR source_type IN ('clause', 'knowledge', 'benefit', 'contract_clause')
          ),
          ADD CONSTRAINT ai_citations_source_ck CHECK (
            (source_id IS NULL AND source_type IS NULL
              AND num_nonnulls(extracted_clause_id, knowledge_article_id) = 1)
            OR (source_id IS NOT NULL AND source_type IS NOT NULL
              AND (extracted_clause_id IS NULL OR source_type = 'clause' AND extracted_clause_id = source_id)
              AND (knowledge_article_id IS NULL OR source_type = 'knowledge' AND knowledge_article_id = source_id))
          )
      `,
        { transaction },
      );
      await queryInterface.sequelize.query(
        "UPDATE ai_citations SET source_type = CASE WHEN extracted_clause_id IS NOT NULL THEN 'clause' ELSE 'knowledge' END, source_id = COALESCE(extracted_clause_id, knowledge_article_id)",
        { transaction },
      );
    });
  },
  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        `
        ALTER TABLE ai_citations
          DROP CONSTRAINT ai_citations_source_ck,
          DROP CONSTRAINT ai_citations_source_type_ck,
          DROP COLUMN source_type,
          DROP COLUMN source_id,
          ADD CONSTRAINT ai_citations_source_ck CHECK (
            num_nonnulls(extracted_clause_id, knowledge_article_id) = 1
          )
      `,
        { transaction },
      );
    });
  },
};
