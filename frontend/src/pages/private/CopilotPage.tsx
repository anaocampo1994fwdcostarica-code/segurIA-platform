// M04 SegurIA Asistente: conversaciones sobre una versión de póliza propia, con citas.
// (El nombre del archivo, la ruta y los endpoints conservan «copilot» por compatibilidad.)
import { useSearchParams } from "react-router-dom";
import ConsentGate from "../../components/intelligence/ConsentGate";
import Conversations from "../../components/intelligence/Conversations";
import { usePolicySelection } from "../../hooks/usePolicySelection";

export default function CopilotPage() {
  const [params] = useSearchParams();
  const selection = usePolicySelection(
    params.get("policyId") ?? "",
    params.get("versionId") ?? "",
  );
  return (
    <div className="insurance-page ai-page assistant-page">
      <header className="assistant-header">
        <h1>SegurIA Asistente</h1>
        <p>Su asistente inteligente en seguros</p>
      </header>
      <ConsentGate>
        {(granted) => <Conversations selection={selection} canRun={granted} benefitContext={params.get("benefitId") ?? undefined} />}
      </ConsentGate>
    </div>
  );
}
