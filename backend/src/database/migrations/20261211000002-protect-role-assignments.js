// C03 (ADR 0028): la copia `users.role` no se escribe directamente, una cuenta existente no
// asciende a platform_admin desde la aplicación y solo un gestor puede tener organización.
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      // Las funciones fijan su search_path con pg_temp al final: una tabla temporal no puede
      // suplantar a las reales dentro de un disparador.
      const [[{ schema }]] = await query('SELECT quote_ident(current_schema()) AS schema');
      const secured = `SET search_path = ${schema}, pg_temp`;
      const [invalid] = await query(`SELECT 1 FROM organization_memberships m JOIN users u ON u.id = m.user_id
        WHERE u.role <> 'insurer_manager' LIMIT 1`);
      // No se borra nada en silencio: los datos incoherentes deben revisarse antes.
      if (invalid.length > 0) throw new Error('Existen membresías de usuarios que no son gestores');

      await query(`CREATE FUNCTION users_role_guard() RETURNS trigger LANGUAGE plpgsql ${secured} AS $fn$
        BEGIN
          IF NEW.role IS DISTINCT FROM OLD.role AND NOT EXISTS (
              SELECT 1 FROM user_roles WHERE user_id = NEW.id AND role_code = NEW.role) THEN
            RAISE EXCEPTION 'users.role es derivado de user_roles' USING ERRCODE = 'SG002';
          END IF;
          RETURN NEW;
        END
      $fn$`);
      await query(`CREATE TRIGGER users_role_guard BEFORE UPDATE OF role ON users
        FOR EACH ROW EXECUTE FUNCTION users_role_guard()`);

      // Solo el dueño de la tabla (migrador u operación) puede ascender una cuenta existente.
      await query(`CREATE FUNCTION user_roles_guard() RETURNS trigger LANGUAGE plpgsql ${secured} AS $fn$
        BEGIN
          IF TG_OP = 'UPDATE' AND NEW.user_id <> OLD.user_id THEN
            RAISE EXCEPTION 'user_id es inmutable' USING ERRCODE = 'SG002';
          END IF;
          IF NEW.role_code = 'platform_admin' AND NOT pg_has_role(
              current_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'MEMBER') THEN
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
      await query(`CREATE TRIGGER user_roles_guard BEFORE INSERT OR UPDATE ON user_roles
        FOR EACH ROW EXECUTE FUNCTION user_roles_guard()`);

      // Se comprueba el estado final (al commit): admite cambiar membresía y rol en cualquier orden.
      await query(`CREATE FUNCTION assert_membership_role() RETURNS trigger LANGUAGE plpgsql ${secured} AS $fn$
        DECLARE effective text;
        BEGIN
          SELECT role_code INTO effective FROM user_roles WHERE user_id = NEW.user_id FOR SHARE;
          IF effective IS DISTINCT FROM 'insurer_manager'
             AND EXISTS (SELECT 1 FROM organization_memberships WHERE user_id = NEW.user_id) THEN
            RAISE EXCEPTION 'Solo un gestor puede tener organización' USING ERRCODE = 'SG003';
          END IF;
          RETURN NULL;
        END
      $fn$`);
      for (const [name, table] of [
        ['memberships_manager_only', 'organization_memberships'],
        ['user_roles_membership_check', 'user_roles'],
      ]) {
        await query(`CREATE CONSTRAINT TRIGGER ${name} AFTER INSERT OR UPDATE ON ${table}
          DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION assert_membership_role()`);
      }
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      await query('DROP TRIGGER users_role_guard ON users');
      await query('DROP TRIGGER user_roles_guard ON user_roles');
      await query('DROP TRIGGER memberships_manager_only ON organization_memberships');
      await query('DROP TRIGGER user_roles_membership_check ON user_roles');
      await query('DROP FUNCTION users_role_guard()');
      await query('DROP FUNCTION user_roles_guard()');
      await query('DROP FUNCTION assert_membership_role()');
    });
  },
};
