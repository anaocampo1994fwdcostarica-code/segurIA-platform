// M12: avisos del titular y su preferencia de correo (ADR 0025). Sin FK a pólizas, trámites ni
// trabajos: un aviso no bloquea borrados. Los avisos se eliminan con la cuenta.
const TYPES = "('policy_processed','claim_deadline','policy_renewal')";

module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      await query(`CREATE TABLE notifications (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        channel VARCHAR(8) NOT NULL CHECK (channel IN ('in_app','email')),
        type VARCHAR(24) NOT NULL CHECK (type IN ${TYPES}),
        title VARCHAR(120) NOT NULL,
        body VARCHAR(500) NOT NULL,
        dedupe_key VARCHAR(200) NOT NULL UNIQUE,
        sent_at TIMESTAMPTZ,
        read_at TIMESTAMPTZ,
        last_attempt_at TIMESTAMPTZ,
        attempts SMALLINT NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await query('CREATE INDEX notifications_user_idx ON notifications (user_id, channel, created_at DESC)');
      await query(
        "CREATE INDEX notifications_pending_email_idx ON notifications (type, created_at) WHERE channel = 'email' AND sent_at IS NULL",
      );
      await query(`CREATE TABLE notification_preferences (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        type VARCHAR(24) NOT NULL CHECK (type IN ${TYPES}),
        email_enabled BOOLEAN NOT NULL DEFAULT false,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT notification_preferences_user_type_uk UNIQUE (user_id, type)
      )`);
    });
  },
  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      await query('DROP TABLE notification_preferences');
      await query('DROP TABLE notifications');
    });
  },
};
