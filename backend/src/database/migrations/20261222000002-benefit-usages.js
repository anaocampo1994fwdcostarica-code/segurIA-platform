module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(
        `
        CREATE UNIQUE INDEX policy_benefits_id_policy_owner_uk ON policy_benefits (id, policy_id, owner_user_id);
        CREATE TABLE benefit_usages (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          benefit_id UUID NOT NULL,
          policy_id UUID NOT NULL,
          owner_user_id UUID NOT NULL,
          client_key UUID NOT NULL,
          used_on DATE NOT NULL,
          quantity DECIMAL(12,2) NOT NULL CHECK (quantity > 0),
          amount_paid DECIMAL(16,2) CHECK (amount_paid >= 0),
          currency CHAR(3) CHECK (currency IN ('CRC','USD')),
          provider VARCHAR(160),
          notes VARCHAR(1000),
          deleted_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          CONSTRAINT benefit_usages_benefit_owner_fk FOREIGN KEY (benefit_id, policy_id, owner_user_id)
            REFERENCES policy_benefits(id, policy_id, owner_user_id) ON DELETE RESTRICT,
          CONSTRAINT benefit_usages_amount_currency_ck CHECK ((amount_paid IS NULL) = (currency IS NULL)),
          CONSTRAINT benefit_usages_client_key_uk UNIQUE (benefit_id, owner_user_id, client_key)
        );
        CREATE INDEX benefit_usages_owner_idx ON benefit_usages (owner_user_id, policy_id, benefit_id, used_on)
          WHERE deleted_at IS NULL;
      `,
        { transaction },
      );
    });
  },
  async down() {
    throw new Error('No se revierte el historial personal de beneficios');
  },
};
