const env = require('../../config/env');
const { isManualCaptureRuntimeAuthorized } = require('../../config/manual-runtime-context');

const recipientQueues = new Map();

function isManualEmissionRuntime() {
  return (
    env.APP_ENV === 'manual' &&
    env.NODE_ENV === 'development' &&
    env.HOST === '127.0.0.1' &&
    env.PORT === 3001 &&
    env.EMAIL_PROVIDER === 'disabled' &&
    isManualCaptureRuntimeAuthorized()
  );
}

async function withEmailEmissionLock(recipient, operation) {
  if (!isManualEmissionRuntime()) return operation();

  const key = String(recipient).trim().toLowerCase();
  const previous = recipientQueues.get(key) ?? Promise.resolve();
  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });
  recipientQueues.set(key, current);
  await previous;

  try {
    return await operation();
  } finally {
    release();
    if (recipientQueues.get(key) === current) recipientQueues.delete(key);
  }
}

module.exports = { isManualEmissionRuntime, withEmailEmissionLock };
