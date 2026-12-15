const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { acquireLiveLock } = require('../../evals/lib/live-lock');

test('serializa ejecuciones reales y libera el bloqueo al finalizar', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'seguria-live-lock-'));
  const lock = path.join(directory, 'evaluation.lock');
  try {
    const release = acquireLiveLock(lock);
    expect(fs.existsSync(lock)).toBe(true);
    expect(() => acquireLiveLock(lock)).toThrow(expect.objectContaining({ code: 'EVAL_LIVE_BUSY' }));
    release();
    release();
    expect(fs.existsSync(lock)).toBe(false);
    expect(() => acquireLiveLock(lock)).not.toThrow();
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
