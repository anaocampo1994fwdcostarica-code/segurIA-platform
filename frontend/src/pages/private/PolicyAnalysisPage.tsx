// M03 SegurIA Intelligence: análisis de una versión de póliza, revisión de las cláusulas
// citadas, confirmación obligatoria y consultas de cobertura y exclusiones.
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Alert } from "../../components/design-system";
import AnalysisView from "../../components/intelligence/AnalysisView";
import ConsentGate from "../../components/intelligence/ConsentGate";
import LoadState from "../../components/intelligence/LoadState";
import ModeNotice from "../../components/intelligence/ModeNotice";
import VersionSelect from "../../components/intelligence/VersionSelect";
import { usePolicySelection } from "../../hooks/usePolicySelection";
import { useResource } from "../../hooks/useResource";
import { getAgents } from "../../services/intelligenceService";

export default function PolicyAnalysisPage() {
  const { policyId = "" } = useParams();
  const [params] = useSearchParams();
  const selection = usePolicySelection(policyId, params.get("versionId") ?? "");
  const agents = useResource(
    getAgents,
    "No pudimos consultar el estado de la IA.",
  );
  const mode = agents.data?.mode;
  const { policies, error, versionId } = selection;

  function content() {
    // La póliza de la URL debe ser propia: nunca se analiza otra en su lugar.
    if (policies && selection.policyId !== policyId)
      return (
        <Alert tone="error">No encontramos esta póliza en su cuenta.</Alert>
      );
    if (error || !versionId)
      return (
        <LoadState
          error={error}
          label="Cargando la póliza"
          onRetry={selection.reload}
        />
      );
    return (
      <>
        <VersionSelect selection={selection} />
        <ConsentGate>
          {(granted) => (
            <AnalysisView
              key={versionId}
              target={{ policyId, versionId }}
              mode={mode}
              canRun={granted && mode !== "disabled"}
            />
          )}
        </ConsentGate>
      </>
    );
  }

  return (
    <div className="insurance-page ai-page">
      <Link to={`/asegurado/polizas/${policyId}`}>← Detalle de la póliza</Link>
      <header>
        <p className="private-portal__eyebrow">SegurIA Intelligence</p>
        <h1>Análisis de su póliza</h1>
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
      {content()}
    </div>
  );
}
