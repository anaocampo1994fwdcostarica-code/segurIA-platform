const fs = require('node:fs');

/** Exclusive process lock; stale locks fail closed and require an operator to verify the PID. */
function acquireLiveLock(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'wx', 0o600);
    fs.writeSync(fd, `${process.pid}\n`);
  } catch (error) {
    if (fd !== undefined) fs.closeSync(fd);
    if (error.code === 'EEXIST') {
      const busy = new Error('Ya existe una evaluación real en ejecución o un bloqueo pendiente de revisar.');
      busy.code = 'EVAL_LIVE_BUSY';
      throw busy;
    }
    throw error;
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    try {
      fs.closeSync(fd);
    } finally {
      fs.unlinkSync(file);
    }
  };
}

module.exports = { acquireLiveLock };
