const mockCreateInteraction = jest.fn();
const mockCreateCitation = jest.fn();
const mockTransaction = jest.fn(async (callback) => callback({ id: 'transaction' }));

jest.mock('../../src/database/models', () => ({
  sequelize: { transaction: mockTransaction },
  AiInteraction: { create: mockCreateInteraction },
  AiCitation: { create: mockCreateCitation },
}));

const interactions = require('../../src/modules/insurance-intelligence/interaction.service');

beforeEach(() => {
  mockCreateInteraction.mockResolvedValue({ id: 'interaction-1' });
  mockCreateCitation.mockClear();
});

test.each([
  ['clause', 'clause-1'],
  ['knowledge', 'article-1'],
  ['benefit', 'benefit-1'],
  ['contract_clause', 'contract-clause-1'],
])('persiste la procedencia de una cita %s en el historial', async (sourceType, sourceId) => {
  await interactions.record(
    { userId: 'user-1' },
    {
      agent: 'coverage_ai',
      result: { points: [] },
      citations: [{ type: sourceType, id: sourceId, quote: 'cita sintética' }],
    },
  );

  expect(mockTransaction).toHaveBeenCalledTimes(1);
  expect(mockCreateCitation).toHaveBeenCalledWith(
    expect.objectContaining({
      aiInteractionId: 'interaction-1',
      sourceType,
      sourceId,
      quotedFragment: 'cita sintética',
      extractedClauseId: sourceType === 'clause' ? sourceId : null,
      knowledgeArticleId: sourceType === 'knowledge' ? sourceId : null,
    }),
    { transaction: { id: 'transaction' } },
  );
});
