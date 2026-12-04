// Módulo `pg` simulado para ejercitar sequelize-cli REAL sin red (opción `dialectModule`). Delega en el `pg`
// real solo para tipos/parsers; reemplaza `Client` por uno que no abre sockets, registra el SQL recibido en
// el archivo FAKE_PG_LOG y responde con datos sintéticos. Solo para pruebas.
'use strict';
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const realPg = require('pg');

const SCHEMA_ROW = { schema_exists: 'seguria_meta', can_use: true, can_create: true };

class FakeClient extends EventEmitter {
  /* Sequelize escucha `connection.on('parameterStatus')` del protocolo. */
  connection = new EventEmitter();

  connect(callback) {
    const done = () => {
      this.connection.emit('parameterStatus', { parameterName: 'server_version', parameterValue: '17.0' });
      if (callback) callback();
    };
    process.nextTick(done);
    return callback ? undefined : Promise.resolve();
  }

  /* Admite query(sql, cb), query(sql, params, cb) y la forma con promesa. */
  query(sql, params, callback) {
    const cb = typeof params === 'function' ? params : callback;
    const result = this.answer(typeof sql === 'string' ? sql : sql.text);
    if (!cb) return Promise.resolve(result);
    process.nextTick(() => cb(null, result));
    return undefined;
  }

  answer(text) {
    fs.appendFileSync(process.env.FAKE_PG_LOG, `${text.replace(/\s+/g, ' ')}\n`);
    if (/server_version/i.test(text)) return { rows: [{ server_version: '17.0' }], rowCount: 1, fields: [] };
    if (/FROM pg_namespace/i.test(text)) {
      const found = process.env.FAKE_PG_SCHEMA_MISSING === '1' ? [] : [SCHEMA_ROW];
      return { rows: found, rowCount: found.length, fields: [] };
    }
    return { rows: [], rowCount: 0, fields: [] };
  }

  end(callback) {
    if (callback) callback();
    return Promise.resolve();
  }

  /* El pool de Sequelize comprueba esto al reutilizar conexiones. */
  get _ending() {
    return false;
  }
}

module.exports = { ...realPg, Client: FakeClient };
