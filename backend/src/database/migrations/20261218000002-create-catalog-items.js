// Catálogos persistentes: una sola tabla para listas administrables (globales o de una aseguradora).
// Los enums técnicos (tipo de seguro, estados, moneda…) siguen en código y CHECK.
// La aplicación no borra filas: se desactivan con is_active = false (disparador).
const CATALOGS = [
  'product_category',
  'provider_category',
  'specialty',
  'service',
  'province',
  'canton',
  'district',
  'document_type',
  'procedure_type',
  'expense_category',
  'payment_method',
  'public_faq',
  'public_contact',
];
const GLOBAL_ONLY = ['province', 'canton', 'district', 'payment_method', 'public_faq', 'public_contact'];
const list = (values) => values.map((value) => `'${value}'`).join(',');

// Solo datos que ya estaban en el código. Las provincias no declaran fuente: están sin verificar.
const PROVINCES = [
  ['san-jose', 'San José'],
  ['alajuela', 'Alajuela'],
  ['cartago', 'Cartago'],
  ['heredia', 'Heredia'],
  ['guanacaste', 'Guanacaste'],
  ['puntarenas', 'Puntarenas'],
  ['limon', 'Limón'],
];
const FAQ = [
  [
    'que-es-seguria',
    '¿Qué es SegurIA?',
    'SegurIA es una plataforma de autoservicio inteligente diseñada para ayudar a las personas aseguradas a comprender, organizar y consultar la información de sus seguros.',
  ],
  [
    'es-aseguradora',
    '¿SegurIA es una compañía aseguradora?',
    'No. SegurIA no comercializa seguros, emite pólizas ni sustituye a su compañía aseguradora. Su propósito es facilitar la comprensión y organización de la información.',
  ],
  [
    'tipos-de-seguro',
    '¿Qué tipos de seguros contempla SegurIA?',
    'La plataforma contempla cinco categorías: seguro médico, automóvil, vida, viaje y hogar.',
  ],
  [
    'ia-confirma-coberturas',
    '¿La inteligencia artificial puede confirmar mis coberturas?',
    'No. La inteligencia artificial proporciona orientación basada en la información disponible. Las condiciones y coberturas deben confirmarse con su aseguradora.',
  ],
  [
    'proteccion-datos',
    '¿Cómo se protege mi información personal?',
    'SegurIA se desarrolla bajo principios de privacidad y seguridad por diseño. Durante la etapa actual de desarrollo y demostración se utilizan solo datos sintéticos.',
  ],
];
const SEEDS = [
  ...PROVINCES.map(([code, label], index) => ['province', code, label, null, (index + 1) * 10]),
  ...FAQ.map(([code, label, value], index) => ['public_faq', code, label, value, (index + 1) * 10]),
  ['public_contact', 'telefono-comercial', 'Teléfono', '+506 8422-9991', 10],
];

const secured = async (query) => {
  const [[{ schema }]] = await query('SELECT quote_ident(current_schema()) AS schema');
  return `SET search_path = ${schema}, pg_temp`;
};
const IS_OWNER = `pg_has_role(current_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER')`;

module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql, options = {}) => queryInterface.sequelize.query(sql, { ...options, transaction });
      const searchPath = await secured(query);

      await query(`CREATE TABLE catalog_items (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        catalog_code VARCHAR(32) NOT NULL CHECK (catalog_code IN (${list(CATALOGS)})),
        organization_id UUID REFERENCES organizations(id) ON DELETE RESTRICT,
        parent_id UUID REFERENCES catalog_items(id) ON DELETE RESTRICT,
        code VARCHAR(40) NOT NULL CHECK (code ~ '^[a-z0-9][a-z0-9_.-]*$'),
        label VARCHAR(200) NOT NULL CHECK (length(btrim(label)) > 0),
        value TEXT CHECK (value IS NULL OR length(value) <= 2000),
        sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 100000),
        is_active BOOLEAN NOT NULL DEFAULT true,
        source_name VARCHAR(160),
        source_url VARCHAR(500),
        source_updated_at DATE,
        created_by UUID REFERENCES users(id) ON DELETE RESTRICT,
        updated_by UUID REFERENCES users(id) ON DELETE RESTRICT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT catalog_items_global_only_ck
          CHECK (organization_id IS NULL OR catalog_code NOT IN (${list(GLOBAL_ONLY)}))
      )`);
      await query(
        'CREATE UNIQUE INDEX catalog_items_global_code_uk ON catalog_items (catalog_code, code) WHERE organization_id IS NULL',
      );
      await query(
        'CREATE UNIQUE INDEX catalog_items_org_code_uk ON catalog_items (organization_id, catalog_code, code) WHERE organization_id IS NOT NULL',
      );
      await query(
        'CREATE INDEX catalog_items_lookup_idx ON catalog_items (catalog_code, organization_id, is_active, sort_order)',
      );
      await query('CREATE INDEX catalog_items_parent_idx ON catalog_items (parent_id)');

      // Padre coherente: cantón → provincia, distrito → cantón, resto → mismo catálogo; y siempre
      // global o de la misma organización. La identidad no cambia después (así no hay ciclos).
      await query(`CREATE FUNCTION catalog_items_guard() RETURNS trigger LANGUAGE plpgsql ${searchPath} AS $fn$
        DECLARE parent catalog_items%ROWTYPE;
        BEGIN
          IF TG_OP = 'UPDATE' THEN
            IF (NEW.id, NEW.catalog_code, NEW.organization_id, NEW.parent_id, NEW.code)
               IS DISTINCT FROM (OLD.id, OLD.catalog_code, OLD.organization_id, OLD.parent_id, OLD.code) THEN
              RAISE EXCEPTION 'La identidad de un elemento de catálogo es inmutable' USING ERRCODE = 'SG003';
            END IF;
            RETURN NEW;
          END IF;
          IF NEW.parent_id IS NULL THEN
            IF NEW.catalog_code IN ('canton', 'district') THEN
              RAISE EXCEPTION 'El catálogo exige un elemento padre' USING ERRCODE = 'SG003';
            END IF;
          ELSE
            SELECT * INTO parent FROM catalog_items WHERE id = NEW.parent_id;
            IF NOT FOUND
               -- Entre paréntesis: PL/pgSQL tomaría el THEN del CASE como fin del IF.
               OR parent.catalog_code <> (CASE NEW.catalog_code
                    WHEN 'canton' THEN 'province' WHEN 'district' THEN 'canton' ELSE NEW.catalog_code END)
               OR (parent.organization_id IS NOT NULL
                   AND parent.organization_id IS DISTINCT FROM NEW.organization_id) THEN
              RAISE EXCEPTION 'Elemento padre incoherente' USING ERRCODE = 'SG003';
            END IF;
          END IF;
          RETURN NEW;
        END
      $fn$`);
      await query(`CREATE TRIGGER catalog_items_guard BEFORE INSERT OR UPDATE ON catalog_items
        FOR EACH ROW EXECUTE FUNCTION catalog_items_guard()`);
      await query(`CREATE FUNCTION catalog_items_no_delete() RETURNS trigger LANGUAGE plpgsql ${searchPath} AS $fn$
        BEGIN
          IF NOT ${IS_OWNER} THEN
            RAISE EXCEPTION 'Los elementos de catálogo se desactivan, no se borran' USING ERRCODE = 'SG003';
          END IF;
          RETURN OLD;
        END
      $fn$`);
      await query(`CREATE TRIGGER catalog_items_no_delete BEFORE DELETE ON catalog_items
        FOR EACH ROW EXECUTE FUNCTION catalog_items_no_delete()`);

      for (const [catalogCode, code, label, value, sortOrder] of SEEDS) {
        await query(
          `INSERT INTO catalog_items (catalog_code, code, label, value, sort_order)
           VALUES (:catalogCode, :code, :label, :value, :sortOrder) ON CONFLICT DO NOTHING`,
          { replacements: { catalogCode, code, label, value, sortOrder } },
        );
      }

      await query(
        'ALTER TABLE insurance_products ADD COLUMN category_item_id UUID REFERENCES catalog_items(id) ON DELETE RESTRICT',
      );
      await query('CREATE INDEX insurance_products_category_idx ON insurance_products (category_item_id)');
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      await query('LOCK TABLE catalog_items IN ACCESS EXCLUSIVE MODE');
      const [rows] = await query(
        'SELECT 1 FROM catalog_items WHERE created_by IS NOT NULL OR updated_by IS NOT NULL LIMIT 1',
      );
      if (rows.length > 0) {
        throw new Error('No se revierte: hay elementos de catálogo creados o modificados por usuarios');
      }
      await query('ALTER TABLE insurance_products DROP COLUMN category_item_id');
      await query('DROP TABLE catalog_items');
      await query('DROP FUNCTION catalog_items_guard()');
      await query('DROP FUNCTION catalog_items_no_delete()');
    });
  },
};
