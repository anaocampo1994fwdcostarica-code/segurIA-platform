// Mis reembolsos (bitácora manual M07). Migración ADITIVA: agrega columnas opcionales y amplía los
// CHECK de estado con dos valores nuevos ('ready_to_send', 'partially_paid'). No modifica ni borra
// registros existentes: los seguimientos anteriores quedan con care_type, provider y monto pagado en NULL.
const STATUSES_OLD = [
  'draft',
  'submitted',
  'in_review',
  'information_required',
  'approved',
  'partially_approved',
  'rejected',
  'paid',
  'closed',
];
const STATUSES_NEW = [...STATUSES_OLD, 'ready_to_send', 'partially_paid'];
const CARE_TYPES = [
  'psychology',
  'physiotherapy',
  'general',
  'specialist',
  'medication',
  'laboratory',
  'diagnostics',
  'hospitalization',
  'other',
];
const list = (values) => values.map((value) => `'${value}'`).join(',');

module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      await query(`ALTER TABLE claim_trackings
        ADD COLUMN care_type VARCHAR(20),
        ADD COLUMN provider_name VARCHAR(160),
        ADD COLUMN amount_paid_provider DECIMAL(12,2),
        ADD COLUMN submitted_on DATE`);
      await query(`ALTER TABLE claim_trackings
        ADD CONSTRAINT claim_tracking_care_type_ck CHECK (care_type IS NULL OR care_type IN (${list(CARE_TYPES)})),
        ADD CONSTRAINT claim_tracking_paid_provider_ck CHECK (amount_paid_provider IS NULL OR amount_paid_provider > 0),
        ADD CONSTRAINT claim_tracking_submitted_on_ck CHECK (submitted_on IS NULL OR submitted_on >= event_date)`);
      await query('ALTER TABLE claim_trackings DROP CONSTRAINT claim_trackings_status_check');
      await query(
        `ALTER TABLE claim_trackings ADD CONSTRAINT claim_trackings_status_check CHECK (status IN (${list(STATUSES_NEW)}))`,
      );
      await query('ALTER TABLE claim_tracking_steps DROP CONSTRAINT claim_tracking_steps_to_status_check');
      await query(
        `ALTER TABLE claim_tracking_steps ADD CONSTRAINT claim_tracking_steps_to_status_check CHECK (to_status IN (${list(STATUSES_NEW)}))`,
      );
      await query(
        'CREATE INDEX claim_trackings_owner_reference_idx ON claim_trackings (user_id, external_reference) WHERE external_reference IS NOT NULL',
      );
    });
  },
  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      const [[{ used }]] = await queryInterface.sequelize.query(
        `SELECT count(*)::int AS used FROM (
           SELECT status FROM claim_trackings WHERE status IN ('ready_to_send','partially_paid')
           UNION ALL SELECT to_status FROM claim_tracking_steps WHERE to_status IN ('ready_to_send','partially_paid')
         ) rows`,
        { transaction },
      );
      if (used > 0) throw new Error('Hay seguimientos con los estados nuevos: no se puede revertir sin perder datos');
      await query('DROP INDEX claim_trackings_owner_reference_idx');
      await query('ALTER TABLE claim_tracking_steps DROP CONSTRAINT claim_tracking_steps_to_status_check');
      await query(
        `ALTER TABLE claim_tracking_steps ADD CONSTRAINT claim_tracking_steps_to_status_check CHECK (to_status IN (${list(STATUSES_OLD)}))`,
      );
      await query('ALTER TABLE claim_trackings DROP CONSTRAINT claim_trackings_status_check');
      await query(
        `ALTER TABLE claim_trackings ADD CONSTRAINT claim_trackings_status_check CHECK (status IN (${list(STATUSES_OLD)}))`,
      );
      await query(`ALTER TABLE claim_trackings
        DROP CONSTRAINT claim_tracking_submitted_on_ck,
        DROP CONSTRAINT claim_tracking_paid_provider_ck,
        DROP CONSTRAINT claim_tracking_care_type_ck,
        DROP COLUMN submitted_on,
        DROP COLUMN amount_paid_provider,
        DROP COLUMN provider_name,
        DROP COLUMN care_type`);
    });
  },
};
