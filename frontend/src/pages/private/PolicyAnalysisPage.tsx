// M03 SegurIA Intelligence: informe de una versión de póliza con sus citas, confirmación
// opcional del titular y consultas de cobertura y exclusiones.
import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Alert } from "../../components/design-system";
import AnalysisView from "../../components/intelligence/AnalysisView";
import ConsentGate from "../../components/intelligence/ConsentGate";
import LoadState from "../../components/intelligence/LoadState";
import VersionSelect from "../../components/intelligence/VersionSelect";
import { usePolicySelection } from "../../hooks/usePolicySelection";

export default function PolicyAnalysisPage() {
  const { policyId = "" } = useParams();
  const [params] = useSearchParams();
  const selection = usePolicySelection(policyId, params.get("versionId") ?? "");
  const { policies, error, versionId } = selection;
  // Versión para la que el titular acaba de autorizar la IA: solo ese clic inicia el análisis.
  const [requested, setRequested] = useState<string | null>(null);
  if (requested !== null && requested !== versionId) setRequested(null);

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
        <ConsentGate
          onDecision={(decision) =>
            setRequested(decision === "granted" ? versionId : null)
          }
        >
          {(granted) => (
            <AnalysisView
              key={versionId}
              target={{ policyId, versionId }}
              canRun={granted}
              startRequested={requested === versionId}
              onStartHandled={() => setRequested(null)}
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
        <p className="private-portal__eyebrow">Su espacio de asegurado</p>
        <h1>Análisis de su póliza</h1>
      </header>
      {content()}
    </div>
  );
}
