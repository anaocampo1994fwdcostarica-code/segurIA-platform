// Objetivos internos y versionados de los agentes activados por eventos (ADR 0034). No contienen
// texto del titular: son la consulta fija con la que cada agente perfila una póliza o un trámite.
// Cambiar un texto exige subir su versión: la huella de entrada invalida los resultados anteriores.
const OBJECTIVES = Object.freeze({
  coverage_ai: {
    version: 'profile-coverage.v1',
    question: 'Resuma las coberturas, límites, deducibles y copagos vigentes de esta póliza.',
  },
  exclusion_ai: {
    version: 'profile-exclusions.v1',
    question: 'Resuma las exclusiones, límites y plazos de espera vigentes de esta póliza.',
  },
  claim_assistant: {
    version: 'claim-guidance.v1',
    question: 'Oriente sobre los próximos pasos y documentos de este trámite según su estado actual.',
  },
});

module.exports = { OBJECTIVES };
