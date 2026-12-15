// Corrige las etiquetas que 20261219000001 insertó con codificación doble («reclamaciÃ³n»).
// Esa migración ya está aplicada y no se edita. Solo toca la etiqueta si sigue siendo la errónea,
// para no pisar un nombre que la administración haya cambiado después.
const LABELS = [
  ['6b824f3f-8d91-48c8-91c6-100000000001', 'Formulario de reclamación'],
  ['6b824f3f-8d91-48c8-91c6-100000000002', 'Formulario de preautorización'],
  ['6b824f3f-8d91-48c8-91c6-100000000003', 'Autorización'],
  ['6b824f3f-8d91-48c8-91c6-100000000005', 'Receta médica'],
  ['6b824f3f-8d91-48c8-91c6-100000000007', 'Resultados de exámenes'],
];
const mojibake = (text) => Buffer.from(text, 'utf8').toString('latin1');

module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      for (const [id, label] of LABELS) {
        await queryInterface.sequelize.query(
          'UPDATE catalog_items SET label = :label WHERE id = :id AND label = :broken',
          { replacements: { id, label, broken: mojibake(label) }, transaction },
        );
      }
    });
  },

  // No se reintroduce el texto dañado: revertir no tiene efecto sobre los datos.
  async down() {},
};
