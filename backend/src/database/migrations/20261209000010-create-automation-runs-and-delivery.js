// M16 (ADR 0026): registro técnico de ejecuciones (RF-27) y estado de entrega del correo (HU-28).
// La bitácora no guarda usuarios, destinatarios ni contenido: solo conteos y códigos.
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      await query(`CREATE TABLE automation_runs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        workflow VARCHAR(24) NOT NULL CHECK (workflow IN ('policy-processing','claim-deadlines','policy-renewals')),
        status VARCHAR(12) NOT NULL DEFAULT 'running' CHECK (status IN ('running','succeeded','failed')),
        signature_hash CHAR(64) NOT NULL,
        correlation_id VARCHAR(64),
        error_code VARCHAR(40),
        selected INTEGER,
        created INTEGER,
        duplicates INTEGER,
        emails_sent INTEGER,
        emails_failed INTEGER,
        emails_skipped INTEGER,
        email_mode VARCHAR(12),
        started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        finished_at TIMESTAMPTZ,
        duration_ms INTEGER
      )`);
      // Anti-repetición: una firma solo vuelve a admitirse si su intento anterior falló.
      await query(
        "CREATE UNIQUE INDEX automation_runs_signature_uk ON automation_runs (signature_hash) WHERE status <> 'failed'",
      );
      await query('CREATE INDEX automation_runs_started_idx ON automation_runs (started_at DESC)');
      await query('CREATE INDEX automation_runs_workflow_idx ON automation_runs (workflow, started_at DESC)');

      await query(`ALTER TABLE notifications
        ADD COLUMN provider_message_id VARCHAR(64),
        ADD COLUMN delivery_status VARCHAR(12),
        ADD COLUMN delivery_error_code VARCHAR(40),
        ADD COLUMN delivery_updated_at TIMESTAMPTZ,
        ADD CONSTRAINT notifications_delivery_status_ck CHECK (
          delivery_status IS NULL OR (channel = 'email'
            AND delivery_status IN ('pending','accepted','delivered','failed','disabled','simulated')))`);
      // Solo los correos todavía reintentables quedan «pendientes». Los antiguos (enviados,
      // descartados o vencidos) quedan sin estado: no hay evidencia y no se inventa.
      await query(`UPDATE notifications SET delivery_status = 'pending'
        WHERE channel = 'email' AND sent_at IS NULL AND attempts < 3
          AND created_at > now() - interval '23 hours'`);
      await query(
        'CREATE UNIQUE INDEX notifications_provider_message_uk ON notifications (provider_message_id) WHERE provider_message_id IS NOT NULL',
      );
    });
  },
  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      await query('DROP INDEX notifications_provider_message_uk');
      await query(`ALTER TABLE notifications
        DROP CONSTRAINT notifications_delivery_status_ck,
        DROP COLUMN provider_message_id,
        DROP COLUMN delivery_status,
        DROP COLUMN delivery_error_code,
        DROP COLUMN delivery_updated_at`);
      await query('DROP TABLE automation_runs');
    });
  },
};
