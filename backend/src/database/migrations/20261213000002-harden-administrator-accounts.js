// R110 (ADR 0028): reduce lo que el rol de la aplicación puede hacer con SQL directo sobre un
// administrador existente. No borra la cuenta ni la inutiliza cambiando su estado fuera del ciclo
// legítimo, y no puede antedatar la auditoría. Sin SECURITY DEFINER. Queda como riesgo residual:
// cambiar su contraseña, crear sesiones o tokens y encadenar la baja (flujos que la app necesita).
const secured = async (query) => {
  const [[{ schema }]] = await query('SELECT quote_ident(current_schema()) AS schema');
  return `SET search_path = ${schema}, pg_temp`;
};

const IS_OWNER = `pg_has_role(current_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER')`;

module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      const searchPath = await secured(query);
      await query(`CREATE FUNCTION users_admin_guard() RETURNS trigger LANGUAGE plpgsql ${searchPath} AS $fn$
        BEGIN
          IF OLD.role = 'platform_admin' AND NOT ${IS_OWNER} THEN
            IF TG_OP = 'DELETE' THEN
              RAISE EXCEPTION 'Una cuenta administradora no se borra desde la aplicación' USING ERRCODE = 'SG002';
            END IF;
            -- Ciclo legítimo: verificación de correo y baja propia (RF-17).
            IF NEW.status IS DISTINCT FROM OLD.status AND (OLD.status, NEW.status) NOT IN (
                ('pending_email_verification', 'active'),
                ('active', 'pending_deletion'),
                ('pending_deletion', 'deleted')) THEN
              RAISE EXCEPTION 'Cambio de estado de administrador no permitido' USING ERRCODE = 'SG002';
            END IF;
          END IF;
          IF TG_OP = 'DELETE' THEN
            RETURN OLD;
          END IF;
          RETURN NEW;
        END
      $fn$`);
      await query(`CREATE TRIGGER users_admin_guard BEFORE UPDATE OR DELETE ON users
        FOR EACH ROW EXECUTE FUNCTION users_admin_guard()`);
      await query(`CREATE FUNCTION audit_logs_stamp() RETURNS trigger LANGUAGE plpgsql ${searchPath} AS $fn$
        BEGIN
          IF NOT ${IS_OWNER} THEN
            NEW.occurred_at := now();
          END IF;
          RETURN NEW;
        END
      $fn$`);
      await query(`CREATE TRIGGER audit_logs_stamp BEFORE INSERT ON audit_logs
        FOR EACH ROW EXECUTE FUNCTION audit_logs_stamp()`);
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      await query('DROP TRIGGER users_admin_guard ON users');
      await query('DROP FUNCTION users_admin_guard()');
      await query('DROP TRIGGER audit_logs_stamp ON audit_logs');
      await query('DROP FUNCTION audit_logs_stamp()');
    });
  },
};
