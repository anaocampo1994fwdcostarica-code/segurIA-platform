// RF-26 / HU-26: evidencia técnica de las integraciones (entidad `integration_logs` del
// anteproyecto). Sin usuarios, destinatarios, contenido, enlaces, tokens ni texto libre: solo
// servicio, operación, modo, resultado, código saneado, correlación y fecha. La aplicación puede
// insertar, leer y purgar por retención, pero no modificar.
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      await query(`CREATE TABLE integration_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        service VARCHAR(12) NOT NULL CONSTRAINT integration_logs_service_ck
          CHECK (service IN ('deepseek','resend','n8n')),
        operation VARCHAR(32) NOT NULL CONSTRAINT integration_logs_operation_ck CHECK (operation ~ '^[a-z0-9_]+$'),
        mode VARCHAR(10) NOT NULL CONSTRAINT integration_logs_mode_ck CHECK (mode IN ('disabled','simulated','live')),
        outcome VARCHAR(10) NOT NULL CONSTRAINT integration_logs_outcome_ck
          CHECK (outcome IN ('success','failure','blocked')),
        error_code VARCHAR(40) CONSTRAINT integration_logs_error_ck CHECK (error_code ~ '^[a-z0-9_]+$'),
        correlation_id UUID NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await query('CREATE INDEX integration_logs_service_idx ON integration_logs (service, outcome, created_at DESC)');
      await query('CREATE INDEX integration_logs_created_idx ON integration_logs (created_at DESC, id DESC)');
      // El nombre del rol de aplicación cambia por entorno: se revoca a todo el que no sea dueño.
      await query(`DO $do$
        DECLARE grantee_name text;
        BEGIN
          FOR grantee_name IN
            SELECT DISTINCT r.rolname
              FROM pg_class c
              CROSS JOIN LATERAL aclexplode(c.relacl) a
              JOIN pg_roles r ON r.oid = a.grantee
             WHERE c.oid = 'integration_logs'::regclass AND a.grantee <> c.relowner
          LOOP
            EXECUTE format('REVOKE UPDATE, TRUNCATE ON integration_logs FROM %I', grantee_name);
          END LOOP;
        END
      $do$`);
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query('DROP TABLE integration_logs');
  },
};
