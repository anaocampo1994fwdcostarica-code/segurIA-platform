// Protocolo de validación real, en orden. La etapa 1 es la prueba mínima de compatibilidad.
const STAGES = Object.freeze({
  1: ['COV-01'],
  2: ['PR-04', 'COV-05', 'EXC-05', 'CA-06', 'CL-04', 'DC-05', 'FI-06', 'SC-04'],
  3: ['SC-01', 'SC-03', 'SC-05'],
  4: ['COV-02', 'EXC-07', 'CA-05', 'CA-08', 'CL-08', 'DC-08', 'PR-08', 'SC-07', 'SC-08'],
});

module.exports = { STAGES };
