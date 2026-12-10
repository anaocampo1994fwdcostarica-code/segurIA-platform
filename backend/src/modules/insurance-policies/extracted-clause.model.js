const { DataTypes, Model } = require('sequelize');

const CLAUSE_TYPES = Object.freeze([
  'coverage',
  'exclusion',
  'deductible',
  'copay',
  'limit',
  'requirement',
  'waiting_period',
]);

module.exports = (sequelize) => {
  class ExtractedClause extends Model {}
  ExtractedClause.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      policyVersionId: { type: DataTypes.UUID, allowNull: false },
      clauseType: { type: DataTypes.STRING(20), allowNull: false },
      sectionRef: { type: DataTypes.STRING(120), allowNull: true },
      pageNumber: { type: DataTypes.INTEGER, allowNull: false },
      title: { type: DataTypes.STRING(200), allowNull: false },
      extractedValue: { type: DataTypes.TEXT, allowNull: false },
      amount: { type: DataTypes.DECIMAL(14, 2), allowNull: true },
      currency: { type: DataTypes.STRING(3), allowNull: true },
      confirmedAt: { type: DataTypes.DATE, allowNull: true },
      // ADR 0033: no nulo = cláusula sustituida por un reanálisis confirmado (histórico, no vigente).
      supersededAt: { type: DataTypes.DATE, allowNull: true },
    },
    { sequelize, modelName: 'ExtractedClause', tableName: 'extracted_clauses', underscored: true },
  );
  return ExtractedClause;
};
module.exports.CLAUSE_TYPES = CLAUSE_TYPES;
