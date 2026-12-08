const { DataTypes, Model } = require('sequelize');

module.exports = (sequelize) => {
  class ChatMessage extends Model {}
  ChatMessage.init(
    {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: sequelize.literal('gen_random_uuid()') },
      conversationId: { type: DataTypes.UUID, allowNull: false },
      role: { type: DataTypes.STRING(10), allowNull: false },
      contentEncrypted: { type: DataTypes.TEXT, allowNull: false },
      aiInteractionId: { type: DataTypes.UUID, allowNull: true },
    },
    { sequelize, modelName: 'ChatMessage', tableName: 'chat_messages', underscored: true },
  );
  return ChatMessage;
};
