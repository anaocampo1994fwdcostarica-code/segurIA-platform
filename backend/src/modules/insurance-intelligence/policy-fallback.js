// Respaldo determinista, rotulado, para las pantallas cuando no hay resultado guardado de un agente:
// coberturas, exclusiones y pasos del trámite desde los datos interpretados de la póliza.
const LABEL = 'Leído de su póliza, sin análisis con IA';

const GENERAL_LABEL = 'Orientación general: su póliza no detalla el trámite';
const GENERAL_STEPS = Object.freeze(
  [
    'Confirme con su aseguradora si el servicio requiere autorización previa.',
    'Pida la lista de documentos y el plazo para presentar el reclamo.',
    'Conserve las facturas e informes originales del servicio.',
  ].map((text, index) => Object.freeze({ order: index + 1, text })),
);

const flat = (value) => String(value).replace(/\s+/g, ' ').trim();

function policyFallback(data) {
  const point = (statement, page, quote) => ({
    statement,
    page,
    quote,
    confirmation: data.isConfirmed(page, quote) ? 'confirmed' : 'pending',
  });
  const ofType = (type, text = (clause) => clause.quote) =>
    data.facts.clauses
      .filter((clause) => clause.clauseType === type)
      .map((clause) => point(flat(text(clause)), clause.pageNumber, clause.quote));
  return {
    source: 'policy_data',
    label: LABEL,
    coverage: data.facts.overview.benefits.map((item) =>
      point(item.limit ? `${item.name}: ${item.limit.text}` : item.name, item.page, item.quote),
    ),
    exclusions: ofType('exclusion'),
    waitingPeriods: ofType('waiting_period', (clause) => clause.title),
    requirements: ofType('requirement'),
  };
}

/** Pasos orientativos del trámite; nunca vacío. */
function claimGuidance(data, preanalysis) {
  const cited = preanalysis.steps.filter((step) => step.quote);
  const steps = cited.length
    ? cited
    : data.facts.clauses
        .filter((clause) => clause.clauseType === 'requirement')
        .slice(0, 8)
        .map((clause, index) => ({
          order: index + 1,
          text: flat(clause.quote),
          page: clause.pageNumber,
          quote: clause.quote,
          confirmation: data.isConfirmed(clause.pageNumber, clause.quote) ? 'confirmed' : 'pending',
        }));
  if (steps.length) return { source: 'policy_data', label: LABEL, steps };
  return { source: 'general', label: GENERAL_LABEL, steps: GENERAL_STEPS };
}

module.exports = { GENERAL_LABEL, GENERAL_STEPS, claimGuidance, policyFallback };
