// Registro de modelos EN MEMORIA para pruebas unitarias (sin PostgreSQL). Soporta solo las
// operaciones que usan los services de IA y Knowledge.
const { randomUUID } = require('node:crypto');
const { Op } = require('sequelize');

function matches(row, where = {}) {
  return Reflect.ownKeys(where).every((key) => {
    const expected = where[key];
    if (key === Op.or) return expected.some((item) => matches(row, item));
    if (key === Op.and) return expected.every((item) => matches(row, item));
    const value = row[key] ?? null;
    if (Array.isArray(expected)) return expected.includes(value);
    if (expected && typeof expected === 'object' && !(expected instanceof Date)) {
      return Reflect.ownKeys(expected).every((op) => {
        if (op === Op.gte) return value >= expected[op];
        if (op === Op.lt) return value < expected[op];
        if (op === Op.ne) return value !== expected[op];
        if (op === Op.or) return expected[op].includes(value);
        return false;
      });
    }
    return value === expected;
  });
}

function createFakeDb(names, relations = {}) {
  const sequelize = { transaction: async (fn) => fn({ LOCK: { UPDATE: 'UPDATE' } }) };
  const db = { sequelize };
  // Única consulta SQL directa que usan los servicios de IA: la generación de memoria del titular.
  const generations = new Map();
  sequelize.query = async (sql, { replacements: { userId } }) => {
    // Bandeja de eventos (outbox, ADR 0034): se prueba contra PostgreSQL en integración.
    if (sql.includes('INTO agent_events')) return [{ id: 'evento' }];
    if (!sql.includes('memory_generation')) throw new Error('SQL no simulado');
    if (sql.startsWith('UPDATE')) generations.set(userId, (generations.get(userId) ?? 0) + 1);
    return [{ generation: generations.get(userId) ?? 0 }];
  };
  let clock = Date.parse('2026-12-07T10:00:00Z');

  for (const name of names) {
    const rows = [];
    const wrap = (row) => {
      if (row.update) return row;
      Object.defineProperties(row, {
        update: { value: async (fields) => Object.assign(row, fields, { updatedAt: new Date() }) },
        destroy: { value: async () => rows.splice(rows.indexOf(row), 1) },
        save: { value: async () => row },
        changed: { value: () => {} },
      });
      return row;
    };
    const select = (options = {}) => {
      let result = rows.filter((row) => matches(row, options.where));
      for (const include of options.include ?? []) {
        const alias = include.as ?? include.association?.as;
        const relation = relations[name]?.[alias];
        if (!relation) continue;
        const [target, foreignKey] = relation;
        for (const row of result) row[alias] = db[target].rows.find((item) => item.id === row[foreignKey]);
        if (include.where) result = result.filter((row) => row[alias] && matches(row[alias], include.where));
      }
      const [field, direction] = options.order?.[0] ?? [];
      if (field) {
        const sign = direction === 'DESC' ? -1 : 1;
        result = [...result].sort((a, b) => (a[field] > b[field] ? sign : a[field] < b[field] ? -sign : 0));
      }
      return result.slice(0, options.limit);
    };
    db[name] = {
      rows,
      associations: Object.fromEntries(Object.keys(relations[name] ?? {}).map((as) => [as, { as }])),
      findAll: async (options) => select(options),
      findOne: async (options) => select(options)[0] ?? null,
      count: async (options) => select(options).length,
      create: async (fields) => {
        clock += 1000;
        const row = wrap({
          id: randomUUID(),
          createdAt: new Date(clock),
          updatedAt: new Date(clock),
          confirmedAt: null,
          ...fields,
        });
        rows.push(row);
        return row;
      },
      update: async (fields, { where }) => {
        const found = select({ where });
        found.forEach((row) => Object.assign(row, fields));
        return [found.length];
      },
      destroy: async ({ where }) => {
        const found = select({ where });
        found.forEach((row) => rows.splice(rows.indexOf(row), 1));
        return found.length;
      },
    };
  }
  return db;
}

module.exports = { createFakeDb };
