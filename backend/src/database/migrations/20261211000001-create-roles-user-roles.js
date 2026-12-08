// C03 (ADR 0028): catálogo de roles y asignación. `user_roles` es la fuente de verdad;
// `users.role` queda como copia derivada: una FK compuesta diferida impide que diverja o que un
// usuario quede sin rol, y la unicidad por usuario impone un único rol efectivo.
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      // Las funciones fijan su search_path con pg_temp al final: una tabla temporal no puede
      // suplantar a las reales dentro de un disparador.
      const [[{ schema }]] = await query('SELECT quote_ident(current_schema()) AS schema');
      const secured = `SET search_path = ${schema}, pg_temp`;
      await query(`CREATE TABLE roles (
        code VARCHAR(30) PRIMARY KEY
          CONSTRAINT roles_code_ck CHECK (code IN ('insured','insurer_manager','platform_admin'))
      )`);
      await query("INSERT INTO roles (code) VALUES ('insured'), ('insurer_manager'), ('platform_admin')");
      await query(`CREATE TABLE user_roles (
        user_id UUID NOT NULL CONSTRAINT user_roles_user_fk REFERENCES users(id) ON DELETE CASCADE,
        role_code VARCHAR(30) NOT NULL CONSTRAINT user_roles_role_fk REFERENCES roles(code),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT user_roles_pk PRIMARY KEY (user_id, role_code),
        CONSTRAINT user_roles_one_effective_uk UNIQUE (user_id)
      )`);
      await query('CREATE INDEX user_roles_role_idx ON user_roles (role_code)');
      await query('INSERT INTO user_roles (user_id, role_code) SELECT id, role FROM users');
      await query(`ALTER TABLE users ADD CONSTRAINT users_effective_role_fk FOREIGN KEY (id, role)
        REFERENCES user_roles (user_id, role_code) DEFERRABLE INITIALLY DEFERRED`);
      // Al crear la cuenta, `role` actúa solo como semilla de la asignación.
      await query(`CREATE FUNCTION users_seed_role() RETURNS trigger LANGUAGE plpgsql ${secured} AS $fn$
        BEGIN
          INSERT INTO user_roles (user_id, role_code) VALUES (NEW.id, NEW.role);
          RETURN NULL;
        END
      $fn$`);
      await query(`CREATE TRIGGER users_seed_role AFTER INSERT ON users
        FOR EACH ROW EXECUTE FUNCTION users_seed_role()`);
      await query(`CREATE FUNCTION user_roles_sync_copy() RETURNS trigger LANGUAGE plpgsql ${secured} AS $fn$
        BEGIN
          UPDATE users SET role = NEW.role_code, updated_at = now()
            WHERE id = NEW.user_id AND role IS DISTINCT FROM NEW.role_code;
          RETURN NULL;
        END
      $fn$`);
      await query(`CREATE TRIGGER user_roles_sync_copy AFTER INSERT OR UPDATE ON user_roles
        FOR EACH ROW EXECUTE FUNCTION user_roles_sync_copy()`);
      // El catálogo es de solo lectura para la aplicación, sea cual sea el nombre de su rol.
      await query(`DO $do$
        DECLARE grantee_name text;
        BEGIN
          FOR grantee_name IN
            SELECT DISTINCT r.rolname
              FROM pg_class c
              CROSS JOIN LATERAL aclexplode(c.relacl) a
              JOIN pg_roles r ON r.oid = a.grantee
             WHERE c.oid = 'roles'::regclass AND a.grantee <> c.relowner
          LOOP
            EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON roles FROM %I', grantee_name);
          END LOOP;
        END
      $do$`);
    });
  },

  // Las asignaciones se conservan en `users.role`, idéntica por construcción.
  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      await query('DROP TRIGGER users_seed_role ON users');
      await query('ALTER TABLE users DROP CONSTRAINT users_effective_role_fk');
      await query('DROP TABLE user_roles');
      await query('DROP TABLE roles');
      await query('DROP FUNCTION users_seed_role()');
      await query('DROP FUNCTION user_roles_sync_copy()');
    });
  },
};
