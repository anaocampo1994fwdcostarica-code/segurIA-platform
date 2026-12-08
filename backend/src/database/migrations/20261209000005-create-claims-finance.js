// Fases 5 y 6: seguimiento personal y movimientos pagados. Los importes recibidos
// permanecen en claim_trackings para evitar duplicarlos en personal_expenses.
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const query = (sql) => queryInterface.sequelize.query(sql, { transaction });
      await query('CREATE UNIQUE INDEX policies_id_owner_phase56_uk ON policies (id, owner_user_id)');
      await query('CREATE UNIQUE INDEX documents_id_owner_phase56_uk ON documents (id, owner_user_id)');
      await query(`CREATE TABLE claim_trackings (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        policy_id UUID NOT NULL,
        claim_type VARCHAR(16) NOT NULL CHECK (claim_type IN ('reimbursement','indemnity')),
        insurance_type VARCHAR(20) NOT NULL CHECK (insurance_type IN ('medical','auto','life','travel','home')),
        title VARCHAR(160) NOT NULL,
        description VARCHAR(2000),
        status VARCHAR(24) NOT NULL CHECK (status IN ('draft','submitted','in_review','information_required','approved','partially_approved','rejected','paid','closed')),
        event_date DATE NOT NULL,
        submitted_at TIMESTAMPTZ,
        next_deadline DATE CHECK (next_deadline IS NULL OR next_deadline >= event_date),
        amount_requested DECIMAL(12,2) NOT NULL CHECK (amount_requested > 0),
        amount_approved DECIMAL(12,2) CHECK (amount_approved IS NULL OR amount_approved >= 0),
        amount_received DECIMAL(12,2) NOT NULL DEFAULT 0 CHECK (amount_received >= 0),
        currency VARCHAR(3) NOT NULL CHECK (currency IN ('CRC','USD')),
        external_reference VARCHAR(120),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT claim_tracking_amounts_ck CHECK (
          amount_received <= amount_requested AND
          (amount_approved IS NULL OR (amount_approved <= amount_requested AND amount_received <= amount_approved)) AND
          (amount_received = 0 OR amount_approved IS NOT NULL)
        ),
        CONSTRAINT claim_tracking_id_owner_uk UNIQUE (id, user_id),
        CONSTRAINT claim_tracking_id_owner_policy_uk UNIQUE (id, user_id, policy_id),
        CONSTRAINT claim_tracking_id_owner_currency_uk UNIQUE (id, user_id, currency),
        CONSTRAINT claim_tracking_policy_owner_fk FOREIGN KEY (policy_id, user_id) REFERENCES policies(id, owner_user_id) ON DELETE RESTRICT
      )`);
      await query(
        'CREATE INDEX claim_trackings_owner_status_idx ON claim_trackings (user_id, status, created_at DESC)',
      );
      await query(
        'CREATE INDEX claim_trackings_owner_deadline_idx ON claim_trackings (user_id, next_deadline) WHERE next_deadline IS NOT NULL',
      );
      await query(`CREATE TABLE claim_tracking_steps (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        claim_tracking_id UUID NOT NULL,
        actor_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        from_status VARCHAR(24),
        to_status VARCHAR(24) NOT NULL CHECK (to_status IN ('draft','submitted','in_review','information_required','approved','partially_approved','rejected','paid','closed')),
        note VARCHAR(1000),
        occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await query(
        'CREATE INDEX claim_tracking_steps_history_idx ON claim_tracking_steps (claim_tracking_id, occurred_at, id)',
      );
      await query(`CREATE TABLE claim_requirements (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        claim_tracking_id UUID NOT NULL REFERENCES claim_trackings(id) ON DELETE RESTRICT,
        source_clause_id UUID REFERENCES extracted_clauses(id) ON DELETE RESTRICT,
        title VARCHAR(200) NOT NULL,
        description VARCHAR(1000) NOT NULL,
        is_fulfilled BOOLEAN NOT NULL DEFAULT false,
        fulfilled_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT claim_requirements_fulfilled_ck CHECK ((is_fulfilled AND fulfilled_at IS NOT NULL) OR (NOT is_fulfilled AND fulfilled_at IS NULL))
      )`);
      await query('CREATE INDEX claim_requirements_claim_idx ON claim_requirements (claim_tracking_id, is_fulfilled)');
      await query(`CREATE TABLE claim_receipts (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        claim_tracking_id UUID NOT NULL REFERENCES claim_trackings(id) ON DELETE RESTRICT,
        amount DECIMAL(12,2) NOT NULL CHECK (amount > 0),
        currency VARCHAR(3) NOT NULL CHECK (currency IN ('CRC','USD')),
        received_on DATE NOT NULL,
        reference VARCHAR(120),
        recorded_by_user_id UUID NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT claim_receipts_owner_fk FOREIGN KEY (claim_tracking_id, recorded_by_user_id) REFERENCES claim_trackings(id, user_id) ON DELETE RESTRICT,
        CONSTRAINT claim_receipts_currency_fk FOREIGN KEY (claim_tracking_id, recorded_by_user_id, currency) REFERENCES claim_trackings(id, user_id, currency) ON DELETE RESTRICT
      )`);
      await query(
        'CREATE INDEX claim_receipts_claim_idx ON claim_receipts (claim_tracking_id, received_on, created_at)',
      );
      await query(`CREATE TABLE claim_tracking_documents (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        claim_tracking_id UUID NOT NULL,
        document_id UUID NOT NULL,
        attached_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT claim_tracking_documents_pair_uk UNIQUE (claim_tracking_id, document_id),
        CONSTRAINT claim_tracking_documents_claim_owner_fk FOREIGN KEY (claim_tracking_id, attached_by_user_id) REFERENCES claim_trackings(id, user_id) ON DELETE RESTRICT,
        CONSTRAINT claim_tracking_documents_document_owner_fk FOREIGN KEY (document_id, attached_by_user_id) REFERENCES documents(id, owner_user_id) ON DELETE RESTRICT
      )`);
      await query(
        'CREATE INDEX claim_tracking_documents_claim_idx ON claim_tracking_documents (claim_tracking_id, created_at)',
      );
      await query(`CREATE TABLE personal_expenses (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        policy_id UUID,
        claim_tracking_id UUID,
        expense_type VARCHAR(20) NOT NULL CHECK (expense_type IN ('premium','deductible','copay','out_of_pocket','other')),
        description VARCHAR(240) NOT NULL,
        amount DECIMAL(12,2) NOT NULL CHECK (amount > 0),
        currency VARCHAR(3) NOT NULL CHECK (currency IN ('CRC','USD')),
        incurred_on DATE NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT personal_expenses_policy_claim_ck CHECK (claim_tracking_id IS NULL OR policy_id IS NOT NULL),
        CONSTRAINT personal_expenses_policy_owner_fk FOREIGN KEY (policy_id, user_id) REFERENCES policies(id, owner_user_id) ON DELETE RESTRICT,
        CONSTRAINT personal_expenses_claim_owner_policy_fk FOREIGN KEY (claim_tracking_id, user_id, policy_id) REFERENCES claim_trackings(id, user_id, policy_id) ON DELETE RESTRICT
      )`);
      await query(
        'CREATE INDEX personal_expenses_owner_date_idx ON personal_expenses (user_id, incurred_on DESC, created_at DESC)',
      );
      await query(
        'CREATE INDEX personal_expenses_policy_idx ON personal_expenses (policy_id, incurred_on) WHERE policy_id IS NOT NULL',
      );
      await query(
        'CREATE INDEX personal_expenses_claim_idx ON personal_expenses (claim_tracking_id) WHERE claim_tracking_id IS NOT NULL',
      );
    });
  },
  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      for (const table of [
        'personal_expenses',
        'claim_tracking_documents',
        'claim_receipts',
        'claim_requirements',
        'claim_tracking_steps',
        'claim_trackings',
      ])
        await queryInterface.dropTable(table, { transaction });
      await queryInterface.sequelize.query('DROP INDEX documents_id_owner_phase56_uk', { transaction });
      await queryInterface.sequelize.query('DROP INDEX policies_id_owner_phase56_uk', { transaction });
    });
  },
};
