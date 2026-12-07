const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class ChatConversation extends Model {}
  ChatConversation.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      userId: { type: DataTypes.UUID, allowNull: false },
      policyId: { type: DataTypes.UUID, allowNull: false },
      policyVersionId: { type: DataTypes.UUID, allowNull: false },
    },
    { sequelize, modelName: 'ChatConversation', tableName: 'chat_conversations', underscored: true },
  );
  return ChatConversation;
};
