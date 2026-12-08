// RF-17 / HU-17 (ADR 0027): estado `deleted` para la cuenta anonimizada y guarda de concurrencia.
// La fila de users permanece, así que una petición en vuelo podría insertar datos privados después
// de la baja: el disparador toma FOR KEY SHARE (espera a la baja en curso) y rechaza con SG001.
const OWNED = [
  ['documents', 'owner_user_id'],
  ['policies', 'owner_user_id'],
  ['claim_trackings', 'user_id'],
  ['personal_expenses', 'user_id'],
  ['ai_interactions', 'user_id'],
  ['chat_conversations', 'user_id'],
  ['ai_quota_usage', 'user_id'],
  ['notifications', 'user_id'],
  ['notification_preferences', 'user_id'],
  ['privacy_requests', 'user_id'],
  ['user_consents', 'user_id'],
  ['auth_sessions', 'user_id'],
  ['password_reset_tokens', 'user_id'],
  ['organization_memberships', 'user_id'],
];
const STATUSES = ['pending_email_verification', 'active', 'suspended', 'locked', 'pending_deletion'];

const statusCheck = (query, statuses) =>
  query(`ALTER TABLE users DROP CONSTRAINT users_status_ck,
    ADD CONSTRAINT users_status_ck CHECK (status IN (${statuses.map((s) => `'${s}'`).join(',')}))`);

module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      await statusCheck(query, [...STATUSES, 'deleted']);
      await query(`CREATE FUNCTION reject_closed_account() RETURNS trigger LANGUAGE plpgsql AS $fn$
        DECLARE account_status text;
        BEGIN
          SELECT status INTO account_status FROM users
            WHERE id = (to_jsonb(NEW) ->> TG_ARGV[0])::uuid FOR KEY SHARE;
          IF account_status IN ('pending_deletion', 'deleted') THEN
            RAISE EXCEPTION 'La cuenta está en proceso de baja' USING ERRCODE = 'SG001';
          END IF;
          RETURN NEW;
        END
      $fn$`);
      for (const [table, column] of OWNED) {
        await query(`CREATE TRIGGER ${table}_open_account BEFORE INSERT ON ${table}
          FOR EACH ROW EXECUTE FUNCTION reject_closed_account('${column}')`);
      }
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      const [rows] = await query("SELECT 1 FROM users WHERE status = 'deleted' LIMIT 1");
      // No se puede deshacer una anonimización: el rollback se detiene si ya hubo bajas.
      if (rows.length > 0) throw new Error('No se puede revertir: existen cuentas eliminadas');
      for (const [table] of OWNED) await query(`DROP TRIGGER ${table}_open_account ON ${table}`);
      await query('DROP FUNCTION reject_closed_account()');
      await statusCheck(query, STATUSES);
    });
  },
};
