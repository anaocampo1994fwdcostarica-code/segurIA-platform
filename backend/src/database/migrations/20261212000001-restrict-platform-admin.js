// R107 (ADR 0028): `platform_admin` solo lo concede, degrada o reutiliza el dueño de las tablas
// (migrador u operación); borrar la cuenta entera sigue siendo posible (riesgo residual R110). La aplicación no puede conseguirlo con SQL directo: ni alta, ni ascenso,
// ni permutando identificadores, ni reactivando un administrador ya anonimizado.
const secured = async (query) => {
  const [[{ schema }]] = await query('SELECT quote_ident(current_schema()) AS schema');
  return `SET search_path = ${schema}, pg_temp`;
};

// Verdadero si quien ejecuta la sentencia es el dueño de la tabla del disparador. Las acciones en
// cascada de las claves foráneas se ejecutan como el dueño, así que no se bloquean.
const IS_OWNER = `pg_has_role(current_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER')`;

module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      const searchPath = await secured(query);

      await query(`CREATE OR REPLACE FUNCTION user_roles_guard() RETURNS trigger LANGUAGE plpgsql ${searchPath} AS $fn$
        BEGIN
          IF TG_OP = 'UPDATE' AND NEW.user_id <> OLD.user_id THEN
            RAISE EXCEPTION 'user_id es inmutable' USING ERRCODE = 'SG002';
          END IF;
          IF NOT ${IS_OWNER} THEN
            IF TG_OP <> 'DELETE' AND NEW.role_code = 'platform_admin'
               AND (TG_OP = 'INSERT' OR OLD.role_code <> 'platform_admin') THEN
              RAISE EXCEPTION 'Ascenso no permitido' USING ERRCODE = 'SG002';
            END IF;
            IF TG_OP <> 'INSERT' AND OLD.role_code = 'platform_admin'
               AND (TG_OP = 'DELETE' OR NEW.role_code <> 'platform_admin') THEN
              RAISE EXCEPTION 'El rol administrador no se retira desde la aplicación' USING ERRCODE = 'SG002';
            END IF;
          END IF;
          IF TG_OP = 'DELETE' THEN
            RETURN OLD;
          END IF;
          RETURN NEW;
        END
      $fn$`);
      await query('DROP TRIGGER user_roles_guard ON user_roles');
      await query(`CREATE TRIGGER user_roles_guard BEFORE INSERT OR UPDATE OR DELETE ON user_roles
        FOR EACH ROW EXECUTE FUNCTION user_roles_guard()`);

      // El id es la identidad a la que apunta la asignación: cambiarlo permitiría heredar un rol.
      // Un administrador anonimizado es definitivo: reactivarlo equivaldría a crear otro.
      await query(`CREATE FUNCTION users_identity_guard() RETURNS trigger LANGUAGE plpgsql ${searchPath} AS $fn$
        BEGIN
          IF NOT ${IS_OWNER} THEN
            IF NEW.id IS DISTINCT FROM OLD.id THEN
              RAISE EXCEPTION 'El identificador de usuario es inmutable' USING ERRCODE = 'SG002';
            END IF;
            IF OLD.role = 'platform_admin' AND OLD.status = 'deleted' THEN
              RAISE EXCEPTION 'Un administrador eliminado no se reutiliza' USING ERRCODE = 'SG002';
            END IF;
            -- Evita redirigir su recuperación de contraseña. La única excepción es anonimizarlo.
            IF OLD.role = 'platform_admin' AND NEW.email IS DISTINCT FROM OLD.email
               AND NEW.status <> 'deleted' THEN
              RAISE EXCEPTION 'El correo de un administrador no cambia desde la aplicación' USING ERRCODE = 'SG002';
            END IF;
          END IF;
          RETURN NEW;
        END
      $fn$`);
      await query(`CREATE TRIGGER users_identity_guard BEFORE UPDATE ON users
        FOR EACH ROW EXECUTE FUNCTION users_identity_guard()`);
      // La guarda de baja (20261210000002) tampoco debe poder suplantarse con una tabla temporal.
      await query(`ALTER FUNCTION reject_closed_account() ${searchPath}`);
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      const searchPath = await secured(query);
      await query('DROP TRIGGER users_identity_guard ON users');
      await query('DROP FUNCTION users_identity_guard()');
      await query('ALTER FUNCTION reject_closed_account() RESET search_path');
      // Restaura la guarda de 20261211000002.
      await query(`CREATE OR REPLACE FUNCTION user_roles_guard() RETURNS trigger LANGUAGE plpgsql ${searchPath} AS $fn$
        BEGIN
          IF TG_OP = 'UPDATE' AND NEW.user_id <> OLD.user_id THEN
            RAISE EXCEPTION 'user_id es inmutable' USING ERRCODE = 'SG002';
          END IF;
          IF NEW.role_code = 'platform_admin' AND NOT ${IS_OWNER} THEN
            IF TG_OP = 'UPDATE' THEN
              IF OLD.role_code <> 'platform_admin' THEN
                RAISE EXCEPTION 'Ascenso no permitido' USING ERRCODE = 'SG002';
              END IF;
            ELSIF NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.user_id AND role = 'platform_admin') THEN
              RAISE EXCEPTION 'Ascenso no permitido' USING ERRCODE = 'SG002';
            END IF;
          END IF;
          RETURN NEW;
        END
      $fn$`);
      await query('DROP TRIGGER user_roles_guard ON user_roles');
      await query(`CREATE TRIGGER user_roles_guard BEFORE INSERT OR UPDATE ON user_roles
        FOR EACH ROW EXECUTE FUNCTION user_roles_guard()`);
    });
  },
};
