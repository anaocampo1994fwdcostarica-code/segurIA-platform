// ADR 0032: generación de memoria por titular (una ejecución anterior a un borrado no puede
// recrear lo borrado) y retiro del tipo «preference», que ningún flujo escribía.
const typeCheck = (values) =>
  `ALTER TABLE agent_memories ADD CONSTRAINT agent_memories_type_ck CHECK (memory_type IN (${values}))`;

const apply = (queryInterface, statements) =>
  queryInterface.sequelize.transaction(async (transaction) => {
    for (const sql of statements) await queryInterface.sequelize.query(sql, { transaction });
  });

module.exports = {
  up: (queryInterface) =>
    apply(queryInterface, [
      'ALTER TABLE users ADD COLUMN memory_generation INTEGER NOT NULL DEFAULT 0',
      "DELETE FROM agent_memories WHERE memory_type = 'preference'",
      'ALTER TABLE agent_memories DROP CONSTRAINT agent_memories_type_ck',
      typeCheck("'episodic'"),
    ]),

  down: (queryInterface) =>
    apply(queryInterface, [
      'ALTER TABLE agent_memories DROP CONSTRAINT agent_memories_type_ck',
      typeCheck("'episodic','preference'"),
      'ALTER TABLE users DROP COLUMN memory_generation',
    ]),
};
