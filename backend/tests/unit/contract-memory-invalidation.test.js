const { AgentMemory } = require('../../src/database/models');
const consent = require('../../src/modules/identity-access/ai-consent.service');
const memory = require('../../src/modules/insurance-intelligence/agent-memory.service');

afterEach(() => jest.restoreAllMocks());

test('invalida recuerdos de una póliza y sube la generación dentro de la transacción', async () => {
  const ctx = Object.freeze({ userId: 'synthetic-owner', role: 'insured', organizationId: null });
  const transaction = { synthetic: true };
  const lock = jest.spyOn(consent, 'lockOwner').mockResolvedValue({});
  const bump = jest.spyOn(consent, 'bumpMemoryGeneration').mockResolvedValue();
  const update = jest.spyOn(AgentMemory, 'update').mockResolvedValue([2]);
  await memory.invalidateForPolicy(ctx, 'synthetic-policy', transaction);
  expect(lock).toHaveBeenCalledWith(ctx, transaction);
  expect(bump).toHaveBeenCalledWith(ctx.userId, transaction);
  expect(update).toHaveBeenCalledWith(
    { invalidatedAt: expect.any(Date) },
    { where: { userId: ctx.userId, policyId: 'synthetic-policy', invalidatedAt: null }, transaction },
  );
});
