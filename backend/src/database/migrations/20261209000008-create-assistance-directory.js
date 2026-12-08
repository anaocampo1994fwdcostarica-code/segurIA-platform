module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      await query(`CREATE TABLE assistance_providers (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
        data_origin VARCHAR(16) NOT NULL CHECK (data_origin IN ('institutional','synthetic')),
        name VARCHAR(160) NOT NULL CHECK (length(btrim(name)) >= 2),
        category VARCHAR(40) NOT NULL CHECK (length(btrim(category)) > 0),
        specialty VARCHAR(100),
        services JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(services) = 'array'),
        location VARCHAR(300),
        service_area VARCHAR(160),
        source_name VARCHAR(160) NOT NULL CHECK (length(btrim(source_name)) > 0),
        source_url VARCHAR(500),
        source_updated_at DATE NOT NULL,
        verified_at TIMESTAMPTZ NOT NULL,
        verified_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        effective_from DATE NOT NULL,
        effective_until DATE,
        visibility VARCHAR(24) NOT NULL DEFAULT 'insured' CHECK (visibility IN ('insured','organization')),
        status VARCHAR(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CHECK (effective_until IS NULL OR effective_until >= effective_from)
      )`);
      await query(
        'CREATE INDEX assistance_providers_org_active_idx ON assistance_providers (organization_id, status, category, name)',
      );
      await query(
        'ALTER TABLE assistance_providers ADD CONSTRAINT assistance_provider_id_org_origin_uk UNIQUE (id, organization_id, data_origin)',
      );
      await query(`CREATE TABLE assistance_contacts (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        provider_id UUID NOT NULL REFERENCES assistance_providers(id) ON DELETE RESTRICT,
        organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
        data_origin VARCHAR(16) NOT NULL CHECK (data_origin IN ('institutional','synthetic')),
        name VARCHAR(120) NOT NULL CHECK (length(btrim(name)) >= 2),
        role VARCHAR(100),
        phone VARCHAR(40),
        email VARCHAR(254),
        source_name VARCHAR(160) NOT NULL CHECK (length(btrim(source_name)) > 0),
        source_url VARCHAR(500),
        source_updated_at DATE NOT NULL,
        verified_at TIMESTAMPTZ NOT NULL,
        verified_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT assistance_contact_provider_org_origin_fk FOREIGN KEY (provider_id, organization_id, data_origin)
          REFERENCES assistance_providers(id, organization_id, data_origin) ON DELETE RESTRICT,
        CONSTRAINT assistance_contact_reachability_ck CHECK (phone IS NOT NULL OR email IS NOT NULL)
      )`);
      await query(
        'CREATE INDEX assistance_contacts_provider_active_idx ON assistance_contacts (provider_id, is_active)',
      );
    });
  },
  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      await query('DROP TABLE assistance_contacts');
      await query('DROP TABLE assistance_providers');
    });
  },
};
