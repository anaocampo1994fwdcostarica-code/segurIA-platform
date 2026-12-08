import { Link } from "react-router-dom";
import { Badge } from "../design-system";
import type { Agent, AiMode } from "../../services/intelligenceService";

const DESCRIPTIONS: Record<string, string> = {
  policy_reader: "Extrae cláusulas citadas de su póliza.",
  coverage_ai: "Responde qué cubre su póliza.",
  exclusion_ai: "Responde qué excluye su póliza.",
  cost_advisor: "Estima cuánto asumiría usted en un gasto.",
  document_check: "Señala qué documentos faltan para un trámite.",
  seguro_chat: "Conversa sobre su póliza con citas.",
  claim_assistant: "Acompañamiento en reclamos.",
  financial_insights: "Análisis financiero de sus seguros.",
};

/** Qué produce el resultado de cada agente, según el modo efectivo del entorno. */
function kindInfo(kind: Agent["kind"], mode: AiMode) {
  if (kind === "calculation")
    return {
      label: "Agente determinista",
      detail: {
        live: "SegurIA calcula el resultado; DeepSeek solo lo explica.",
        simulated:
          "SegurIA calcula el resultado; la explicación es simulada, sin modelo de IA.",
        disabled:
          "SegurIA calcula el resultado; no hay modelo disponible para explicarlo.",
      }[mode],
    };
  return {
    label: "Usa modelo de IA",
    detail: {
      live: "La respuesta la redacta DeepSeek real; verifíquela con las citas.",
      simulated:
        "Modo simulado: las respuestas no provienen de un modelo de IA.",
      disabled: "Proveedor no disponible en este entorno.",
    }[mode],
  };
}

function AgentLink({ id, policyId }: { id: string; policyId: string }) {
  if (id === "seguro_chat")
    return <Link to="/asegurado/copilot">Abrir Copilot</Link>;
  if (id === "cost_advisor") return <a href="#cost-advisor">Usar abajo</a>;
  if (id === "document_check") return <a href="#document-check">Usar abajo</a>;
  if (id === "claim_assistant")
    return <Link to="/asegurado/reembolsos">Abrir mis seguimientos</Link>;
  if (id === "financial_insights")
    return <Link to="/asegurado/finanzas">Abrir SegurIA Finance</Link>;
  if (["policy_reader", "coverage_ai", "exclusion_ai"].includes(id))
    return (
      <Link
        to={
          policyId
            ? `/asegurado/polizas/${policyId}/analisis`
            : "/asegurado/polizas"
        }
      >
        Abrir análisis de póliza
      </Link>
    );
  return null;
}

export default function AgentCatalog({
  agents,
  mode,
  policyId,
  budgetAvailable = true,
}: {
  agents: Agent[];
  mode: AiMode;
  policyId: string;
  budgetAvailable?: boolean;
}) {
  const exhausted = mode === "live" && !budgetAvailable;
  return (
    <ul className="ai-grid">
      {agents.map((agent) => {
        const info = kindInfo(agent.kind, exhausted ? "disabled" : mode);
        return (
          <li key={agent.id}>
            <h3>{agent.name}</h3>
            <p>{DESCRIPTIONS[agent.id]}</p>
            <p className="ds-note">
              <strong>{info.label}.</strong> {info.detail}
            </p>
            <Badge tone={agent.available && !exhausted ? "success" : "warning"}>
              {!agent.available
                ? "No disponible aún"
                : mode === "disabled"
                  ? "Deshabilitado"
                  : exhausted
                    ? "Sin presupuesto"
                    : "Disponible"}
            </Badge>
            {agent.available && <AgentLink id={agent.id} policyId={policyId} />}
          </li>
        );
      })}
    </ul>
  );
}
