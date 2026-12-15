// El registro determinista del trámite nunca bloquea ni revierte la operación de negocio.
jest.mock('../../src/modules/insurance-intelligence/orchestration/agent-jobs.service', () => ({
  emitSafely: jest.fn(async () => 'encolado'),
}));
jest.mock('../../src/modules/insurance-intelligence/orchestration/ai-engine-metrics.service', () => ({}));
jest.mock('../../src/modules/insurance-intelligence/claim-orientation', () => ({ recordClaimRun: jest.fn() }));

const { recordClaimRun } = require('../../src/modules/insurance-intelligence/claim-orientation');
const events = require('../../src/modules/insurance-intelligence/agent-events.service');

const emit = () => events.emitSafely({ userId: 'u' }, 'claim_created', { claimId: 'c' });

test('no espera a un registro que todavía no termina', async () => {
  let finish;
  recordClaimRun.mockReturnValue(new Promise((resolve) => (finish = resolve)));
  await expect(emit()).resolves.toBe('encolado');
  finish();
  await events.settleClaimRecords();
  expect(recordClaimRun).toHaveBeenCalledWith({ userId: 'u' }, 'c');
});

test('un fallo del registro no llega a la operación', async () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  recordClaimRun.mockRejectedValue(new Error('base caída'));
  await expect(emit()).resolves.toBe('encolado');
  await events.settleClaimRecords();
  expect(log).toHaveBeenCalledTimes(1);
  expect(log.mock.calls[0][0]).not.toContain('base caída');
});
