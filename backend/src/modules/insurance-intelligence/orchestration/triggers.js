// Catálogo cerrado de eventos de negocio que activan agentes (ADR 0034 §5). Un evento que no está
// aquí NUNCA activa IA: navegar, listar, iniciar sesión, editar datos no contractuales, etc.
//   mode:   'automatic' (lo origina el sistema) | 'explicit' (lo pide el titular)
//   inline: se ejecuta dentro de la solicitud (el titular espera el resultado)
//   agents: agentes de la cadena; los que dependen de otro se encadenan con `chain`
const EVENTS = Object.freeze({
  policy_created: { mode: 'automatic', inline: false, agents: ['policy_reader'] },
  policy_version_added: { mode: 'automatic', inline: false, agents: ['policy_reader'] },
  analysis_requested: { mode: 'explicit', inline: true, agents: ['policy_reader'] },
  analysis_confirmed: { mode: 'automatic', inline: false, agents: ['coverage_ai', 'exclusion_ai'] },
  insights_refresh_requested: { mode: 'explicit', inline: false, agents: ['coverage_ai', 'exclusion_ai'] },
  claim_created: { mode: 'automatic', inline: false, agents: ['document_check'] },
  claim_document_attached: { mode: 'automatic', inline: false, agents: ['document_check'] },
  claim_status_changed: { mode: 'automatic', inline: false, agents: ['document_check'] },
  claim_insights_refresh_requested: { mode: 'explicit', inline: false, agents: ['document_check'] },
  finance_insights_requested: { mode: 'explicit', inline: true, agents: ['financial_insights'] },
  cost_estimate_requested: { mode: 'explicit', inline: true, agents: ['cost_advisor'] },
});

// DocumentCheck -> ClaimAssistant: el segundo se crea al terminar el primero.
const CHAIN = Object.freeze({ document_check: 'claim_assistant' });

module.exports = { CHAIN, EVENTS };
