// M04 SegurIA Copilot: conversaciones sobre una versión de póliza propia, con citas.
import { Link, useSearchParams } from "react-router-dom";
import { Alert } from "../../components/design-system";
import ConsentGate from "../../components/intelligence/ConsentGate";
import Conversations from "../../components/intelligence/Conversations";
import ModeNotice from "../../components/intelligence/ModeNotice";
import PolicyPicker from "../../components/intelligence/PolicyPicker";
import { usePolicySelection } from "../../hooks/usePolicySelection";
import { useResource } from "../../hooks/useResource";
import { getAgents } from "../../services/intelligenceService";

export default function CopilotPage() {
  const [params] = useSearchParams();
  const selection = usePolicySelection(
    params.get("policyId") ?? "",
    params.get("versionId") ?? "",
  );
  const agents = useResource(
    getAgents,
    "No pudimos consultar el estado de la IA.",
  );
  const mode = agents.data?.mode;
  return (
    <div className="insurance-page ai-page">
      <header>
        <p className="private-portal__eyebrow">SegurIA Copilot</p>
        <h1>Pregunte sobre su póliza</h1>
        <p>
          Las respuestas se basan en las cláusulas que usted confirmó y en
          conocimiento verificado.
        </p>
      </header>
      <ModeNotice
        mode={mode}
        model={agents.data?.model}
        budgetAvailable={agents.data?.budgetAvailable}
      />
      {agents.error && (
        <Alert tone="warning">
          No pudimos confirmar el proveedor ni el modo de IA activos.
        </Alert>
      )}
      <PolicyPicker selection={selection} />
      {selection.policyId && (
        <p className="ds-note">
          La póliza y versión elegidas se usan al crear una conversación nueva.{" "}
          <Link to={`/asegurado/polizas/${selection.policyId}/analisis`}>
            Revisar su análisis
          </Link>
        </p>
      )}
      <ConsentGate>
        {(granted) => (
          <Conversations
            selection={selection}
            canRun={granted && mode !== "disabled"}
          />
        )}
      </ConsentGate>
    </div>
  );
}
