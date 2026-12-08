// M05 Agentes IA: catálogo y estado, CostAdvisor, DocumentCheck historial de consultas y memoria.
import { Card } from "../../components/design-system";
import AgentCatalog from "../../components/intelligence/AgentCatalog";
import ConsentGate from "../../components/intelligence/ConsentGate";
import CostAdvisorForm from "../../components/intelligence/CostAdvisorForm";
import DocumentCheckForm from "../../components/intelligence/DocumentCheckForm";
import LoadState from "../../components/intelligence/LoadState";
import MemoryPanel from "../../components/intelligence/MemoryPanel";
import ModeNotice from "../../components/intelligence/ModeNotice";
import PolicyPicker from "../../components/intelligence/PolicyPicker";
import {
  AGENT_NAMES,
  formatDate,
  STATUS_LABELS,
} from "../../components/intelligence/labels";
import { usePolicySelection } from "../../hooks/usePolicySelection";
import { useResource } from "../../hooks/useResource";
import * as ai from "../../services/intelligenceService";

function origin(item: ai.Interaction) {
  // Registros antiguos sin llamada pueden venir marcados como "live".
  if (item.mode === "none" || item.promptVersion === "sin-llamada")
    return "Sin llamada al modelo";
  if (item.mode === "simulated") return "Simulada";
  if (item.status === "provider_error") return "Sin respuesta del proveedor";
  return item.model ? `DeepSeek real (${item.model})` : "DeepSeek real";
}

export default function AgentsPage() {
  const selection = usePolicySelection();
  const catalog = useResource(
    ai.getAgents,
    "No pudimos cargar el catálogo de agentes.",
  );
  const history = useResource(
    ai.listInteractions,
    "No pudimos cargar el historial.",
  );
  const memory = useResource(
    ai.listMemories,
    "No pudimos cargar la memoria de los agentes.",
  );
  const mode = catalog.data?.mode;
  const { policyId, versionId } = selection;
  const refresh = () => {
    void history.reload();
    void memory.reload();
  };

  return (
    <div className="insurance-page ai-page">
      <header>
        <p className="private-portal__eyebrow">Su espacio de asegurado</p>
        <h1>Agentes IA</h1>
        <p>
          Los agentes orientan con base en sus documentos. No aprueban ni
          garantizan coberturas.
        </p>
      </header>
      <ModeNotice
        mode={mode}
        model={catalog.data?.model}
        budgetAvailable={catalog.data?.budgetAvailable}
      />

      <section aria-labelledby="catalog-title">
        <h2 id="catalog-title">Catálogo</h2>
        {!catalog.data ? (
          <LoadState
            error={catalog.error}
            label="Cargando agentes"
            onRetry={() => void catalog.reload()}
          />
        ) : (
          <AgentCatalog
            agents={catalog.data.agents}
            mode={catalog.data.mode}
            budgetAvailable={catalog.data.budgetAvailable}
            policyId={policyId}
          />
        )}
      </section>

      <PolicyPicker selection={selection} />
      <ConsentGate onDecision={refresh}>
        {(granted) =>
          versionId && (
            <>
              <CostAdvisorForm
                key={`cost-${versionId}`}
                target={{ policyId, versionId }}
                canRun={granted && mode !== "disabled"}
                onDone={refresh}
              />
              <DocumentCheckForm
                key={`check-${versionId}`}
                target={{ policyId, versionId }}
                canRun={granted && mode !== "disabled"}
                onDone={refresh}
              />
            </>
          )
        }
      </ConsentGate>

      <Card aria-labelledby="history-title">
        <h2 id="history-title">Historial de consultas</h2>
        {!history.data ? (
          <LoadState
            error={history.error}
            label="Cargando historial"
            onRetry={refresh}
          />
        ) : history.data.interactions.length === 0 ? (
          <p>Todavía no hay consultas registradas.</p>
        ) : (
          <ul className="ai-list">
            {history.data.interactions.map((item) => (
              <li key={item.id}>
                <strong>{AGENT_NAMES[item.agent] ?? item.agent}</strong>
                <span>
                  {STATUS_LABELS[item.status] ?? item.status} · {origin(item)} ·{" "}
                  {formatDate(item.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <MemoryPanel memory={memory} />
    </div>
  );
}
