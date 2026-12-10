// ADR 0034 (corrección de robustez):
//  - `agent_events`: bandeja de salida transaccional (outbox). Se escribe en la MISMA transacción que
//    el cambio de negocio, de modo que un cierre entre el commit y el encolado no pierde el evento: un
//    reconciliador determinista lo convierte en trabajos. Idempotente por usuario+evento+sujeto+huella.
//  - `agent_jobs.lease_token`: token de cerco (fencing). Cada reclamo estrena un token; un trabajo cuyo
//    arrendamiento venció y fue recuperado ya no puede escribir resultado ni estado.
// Reversible: `down` elimina la tabla y la columna (la bandeja es derivable: solo contiene eventos recientes).
const EVENTS = `('policy_created','policy_version_added','analysis_confirmed','claim_created','claim_document_attached','claim_status_changed')`;

module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });

      await query('ALTER TABLE agent_jobs ADD COLUMN lease_token UUID');
      // Sin restricción NOT NULL: un trabajo 'running' sin token (anterior a esta migración) solo puede
      // recuperarse por vencimiento; el cerco exige un token coincidente, así que nunca cierra nada.

      await query(`CREATE TABLE agent_events (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        event VARCHAR(40) NOT NULL CONSTRAINT agent_events_event_ck CHECK (event IN ${EVENTS}),
        subject_type VARCHAR(20) NOT NULL CONSTRAINT agent_events_subject_ck CHECK (subject_type IN ('policy_version','claim')),
        subject_id UUID NOT NULL,
        policy_id UUID,
        fingerprint CHAR(64) NOT NULL,
        status VARCHAR(10) NOT NULL DEFAULT 'pending'
          CONSTRAINT agent_events_status_ck CHECK (status IN ('pending','processed','failed','cancelled')),
        attempts SMALLINT NOT NULL DEFAULT 0 CONSTRAINT agent_events_attempts_ck CHECK (attempts >= 0),
        processed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT agent_events_processed_ck CHECK (status <> 'processed' OR processed_at IS NOT NULL),
        CONSTRAINT agent_events_idempotency_uk UNIQUE (user_id, event, subject_type, subject_id, fingerprint)
      )`);
      await query("CREATE INDEX agent_events_pending_idx ON agent_events (created_at) WHERE status = 'pending'");
      await query('CREATE INDEX agent_events_user_idx ON agent_events (user_id, created_at DESC)');
      // RF-17: la fila de users se anonimiza, no se borra; se rechazan escrituras tras la baja.
      await query(`CREATE TRIGGER agent_events_open_account BEFORE INSERT ON agent_events
        FOR EACH ROW EXECUTE FUNCTION reject_closed_account('user_id')`);
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      await query('DROP TABLE IF EXISTS agent_events');
      await query('ALTER TABLE agent_jobs DROP COLUMN IF EXISTS lease_token');
    });
  },
};
