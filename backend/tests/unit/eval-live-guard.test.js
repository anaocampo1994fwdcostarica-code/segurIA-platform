const { checkLiveRequest } = require('../../evals/lib/live-guard');
const { RUN_LIMITS } = require('../../src/modules/insurance-intelligence/agents/meter');

const authorized = { EVAL_LIVE_AUTHORIZED: 'si' };

test('el modo real se rechaza sin autorización expresa, en CI o fuera del tope', () => {
  expect(checkLiveRequest({}, '0.25', 0.25)).toContain('autorización expresa');
  expect(checkLiveRequest({ EVAL_LIVE_AUTHORIZED: 'true' }, '0.25', 0.25)).toContain('autorización expresa');
  expect(checkLiveRequest({ ...authorized, CI: 'true' }, '0.25', 0.25)).toContain('CI');
  for (const max of [undefined, '0', '-1', '0.26', 'abc'])
    expect(checkLiveRequest(authorized, max, 0.25)).toContain('--max-usd');
  expect(checkLiveRequest(authorized, '0.25', 0.25)).toBeNull();
});

test('los topes acumulados por ejecución son los aprobados', () => {
  expect(RUN_LIMITS).toMatchObject({ providerCalls: 10, outputTokens: 24_576, costNano: 100_000_000n });
});
