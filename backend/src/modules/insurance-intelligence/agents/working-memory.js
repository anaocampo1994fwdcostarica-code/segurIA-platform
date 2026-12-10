// Memoria de trabajo: estado temporal de UNA ejecución, en memoria del proceso. No guarda
// razonamiento del modelo: solo acciones, resultados, referencias y consumo.
function createEvidenceRegistry() {
  const byKey = new Map();
  const items = [];
  const counters = { C: 0, K: 0 };
  return {
    /** Asigna alias estables (C1, K1) y deduplica. El modelo nunca ve identificadores. */
    add(list) {
      return list.map((item) => {
        const key = `${item.type}:${item.id}`;
        if (!byKey.has(key)) {
          const prefix = item.type === 'knowledge' ? 'K' : 'C';
          counters[prefix] += 1;
          const stored = { ...item, ref: `${prefix}${counters[prefix]}` };
          byKey.set(key, stored);
          items.push(stored);
        }
        return byKey.get(key);
      });
    },
    all: () => [...items],
  };
}

function createWorkingMemory({ objective, evidence = createEvidenceRegistry(), actions = [], facts = {} }) {
  return {
    objective,
    evidence,
    actions,
    observations: [],
    missing: [],
    facts,
    decisions: 0,
    toolCalls: 0,
    // Resultados ya obtenidos por firma canónica: una consulta equivalente no se vuelve a ejecutar.
    results: new Map(),
    repeats: 0,
    invalid: 0,
    protocol: 0,
    // Turnos de corrección que no cuentan como pasos productivos del agente.
    free: 0,
    // Motivo por el que el siguiente turno solo admite decisiones de control (null = no).
    closing: null,
    stopReason: null,
  };
}

module.exports = { createEvidenceRegistry, createWorkingMemory };
