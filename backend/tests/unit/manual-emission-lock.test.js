const manualEnv = {
  APP_ENV: 'manual',
  NODE_ENV: 'development',
  HOST: '127.0.0.1',
  PORT: 3001,
  EMAIL_PROVIDER: 'disabled',
};

jest.mock('../../src/config/env', () => manualEnv);
jest.mock('../../src/config/manual-runtime-context', () => ({
  isManualCaptureRuntimeAuthorized: jest.fn(() => true),
}));

const { isManualCaptureRuntimeAuthorized } = require('../../src/config/manual-runtime-context');
const {
  isManualEmissionRuntime,
  withEmailEmissionLock,
} = require('../../src/modules/notifications/manual-emission-lock');

function deferred() {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('serialización de emisiones del entorno manual', () => {
  test('preserva orden FIFO para entregas concurrentes al mismo destinatario', async () => {
    const firstCanFinish = deferred();
    const events = [];
    const first = withEmailEmissionLock(' User@example.test ', async () => {
      events.push('primera-inicia');
      await firstCanFinish.promise;
      events.push('primera-captura');
    });
    const second = withEmailEmissionLock('user@example.test', async () => {
      events.push('segunda-inicia');
      events.push('segunda-captura');
    });

    await Promise.resolve();
    expect(events).toEqual(['primera-inicia']);
    firstCanFinish.resolve();
    await Promise.all([first, second]);
    expect(events).toEqual(['primera-inicia', 'primera-captura', 'segunda-inicia', 'segunda-captura']);
  });

  test('deja operar en paralelo destinatarios diferentes', async () => {
    const started = [];
    await Promise.all(
      ['a@example.test', 'b@example.test'].map((email) =>
        withEmailEmissionLock(email, async () => started.push(email)),
      ),
    );
    expect(started).toHaveLength(2);
  });

  test('no activa la cola antes de la autorización efectiva del contexto manual', async () => {
    isManualCaptureRuntimeAuthorized.mockReturnValue(false);
    expect(isManualEmissionRuntime()).toBe(false);
    const events = [];
    await Promise.all([
      withEmailEmissionLock('x@example.test', async () => events.push('a')),
      withEmailEmissionLock('x@example.test', async () => events.push('b')),
    ]);
    expect(events).toHaveLength(2);
  });
});
