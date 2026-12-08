// RF-25 / HU-25: bitácora técnica append-only. Sin FKs (el actor es una referencia seudónima que
// sobrevive a la baja), sin texto libre, IP, correo ni contenido privado: solo identificadores y
// códigos. Doble protección: privilegios revocados y disparadores que rechazan cambios.
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      await query(`CREATE TABLE audit_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        actor_user_id UUID,
        actor_role VARCHAR(30),
        action VARCHAR(48) NOT NULL CHECK (action ~ '^[a-z_.]+$'),
        outcome VARCHAR(10) NOT NULL CHECK (outcome IN ('success','denied','failure')),
        resource_type VARCHAR(30),
        resource_id UUID,
        organization_id UUID,
        correlation_id UUID NOT NULL,
        detail_code VARCHAR(40) CHECK (detail_code ~ '^[a-z0-9_]+$')
      )`);
      await query('CREATE INDEX audit_logs_occurred_idx ON audit_logs (occurred_at DESC, id DESC)');
      await query('CREATE INDEX audit_logs_action_idx ON audit_logs (action, occurred_at DESC)');
      await query('CREATE INDEX audit_logs_actor_idx ON audit_logs (actor_user_id, occurred_at DESC)');
      await query(`CREATE FUNCTION audit_logs_immutable() RETURNS trigger LANGUAGE plpgsql AS $fn$
        BEGIN
          RAISE EXCEPTION 'audit_logs es de solo inserción' USING ERRCODE = 'insufficient_privilege';
        END
      $fn$`);
      await query(`CREATE TRIGGER audit_logs_no_change BEFORE UPDATE OR DELETE ON audit_logs
        FOR EACH ROW EXECUTE FUNCTION audit_logs_immutable()`);
      await query(`CREATE TRIGGER audit_logs_no_truncate BEFORE TRUNCATE ON audit_logs
        FOR EACH STATEMENT EXECUTE FUNCTION audit_logs_immutable()`);
      // El nombre del rol de aplicación cambia por entorno: se revoca a todo el que no sea dueño.
      await query(`DO $do$
        DECLARE grantee_name text;
        BEGIN
          FOR grantee_name IN
            SELECT DISTINCT r.rolname
              FROM pg_class c
              CROSS JOIN LATERAL aclexplode(c.relacl) a
              JOIN pg_roles r ON r.oid = a.grantee
             WHERE c.oid = 'audit_logs'::regclass AND a.grantee <> c.relowner
          LOOP
            EXECUTE format('REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs FROM %I', grantee_name);
          END LOOP;
        END
      $do$`);
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query('DROP TABLE audit_logs', { transaction });
      await queryInterface.sequelize.query('DROP FUNCTION audit_logs_immutable()', { transaction });
    });
  },
};
