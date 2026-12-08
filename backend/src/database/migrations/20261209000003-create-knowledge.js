// Fase 4 (M10): fuentes verificables y artículos con visibilidad y versión (arquitectura §11.3).
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      await query(`CREATE TABLE knowledge_sources (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name VARCHAR(160) NOT NULL,
        publisher VARCHAR(160) NOT NULL,
        reference_url VARCHAR(300),
        organization_id UUID REFERENCES organizations(id) ON DELETE RESTRICT,
        verified_at TIMESTAMPTZ NOT NULL,
        verified_by UUID REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await query(`CREATE TABLE knowledge_articles (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        series_id UUID NOT NULL,
        version_number INTEGER NOT NULL DEFAULT 1 CONSTRAINT knowledge_articles_version_ck CHECK (version_number > 0),
        title VARCHAR(160) NOT NULL,
        content TEXT NOT NULL,
        article_type VARCHAR(16) NOT NULL CONSTRAINT knowledge_articles_type_ck CHECK (article_type IN ('article','guide','procedure')),
        visibility VARCHAR(24) NOT NULL CONSTRAINT knowledge_articles_visibility_ck CHECK (visibility IN
          ('platform','organization_public','organization_restricted')),
        organization_id UUID REFERENCES organizations(id) ON DELETE RESTRICT,
        policy_type VARCHAR(20) CONSTRAINT knowledge_articles_policy_type_ck CHECK (policy_type IS NULL OR policy_type IN
          ('medical','auto','life','travel','home')),
        source_id UUID NOT NULL REFERENCES knowledge_sources(id) ON DELETE RESTRICT,
        verified_at TIMESTAMPTZ,
        status VARCHAR(16) NOT NULL DEFAULT 'draft' CONSTRAINT knowledge_articles_status_ck CHECK (status IN ('draft','published','archived')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT knowledge_articles_series_uk UNIQUE (series_id, version_number),
        CONSTRAINT knowledge_articles_scope_ck CHECK ((visibility = 'platform') = (organization_id IS NULL)),
        CONSTRAINT knowledge_articles_verified_ck CHECK (status <> 'published' OR verified_at IS NOT NULL)
      )`);
      await query(
        'CREATE INDEX knowledge_articles_visible_idx ON knowledge_articles (status, visibility, policy_type)',
      );
      // Una sola versión publicada por serie, también ante publicaciones simultáneas.
      await query(
        "CREATE UNIQUE INDEX knowledge_articles_one_published_idx ON knowledge_articles (series_id) WHERE status = 'published'",
      );
      await query('CREATE INDEX knowledge_articles_org_idx ON knowledge_articles (organization_id)');
    });
  },
  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query('DROP TABLE knowledge_articles', { transaction });
      await queryInterface.sequelize.query('DROP TABLE knowledge_sources', { transaction });
    });
  },
};
