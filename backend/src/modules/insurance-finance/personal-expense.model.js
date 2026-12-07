const { DataTypes, Model } = require('sequelize');
module.exports = (sequelize) => {
  class PersonalExpense extends Model {}
  PersonalExpense.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      userId: { type: DataTypes.UUID, allowNull: false },
      policyId: { type: DataTypes.UUID, allowNull: true },
      claimTrackingId: { type: DataTypes.UUID, allowNull: true },
      expenseType: { type: DataTypes.STRING(20), allowNull: false },
      description: { type: DataTypes.STRING(240), allowNull: false },
      amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
      currency: { type: DataTypes.STRING(3), allowNull: false },
      incurredOn: { type: DataTypes.DATEONLY, allowNull: false },
    },
    { sequelize, modelName: 'PersonalExpense', tableName: 'personal_expenses', underscored: true },
  );
  PersonalExpense.associate = (models) => {
    PersonalExpense.belongsTo(models.User, { foreignKey: 'userId', as: 'owner' });
    PersonalExpense.belongsTo(models.Policy, { foreignKey: 'policyId', as: 'policy' });
    PersonalExpense.belongsTo(models.ClaimTracking, { foreignKey: 'claimTrackingId', as: 'claim' });
  };
  return PersonalExpense;
};
