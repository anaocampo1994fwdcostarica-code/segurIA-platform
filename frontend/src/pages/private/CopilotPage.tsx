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
    <div className="insurance-page ai-page assistant-page segurochat-page">
      <header className="assistant-header">
        <h1>SeguroChat</h1>
        <p>Tu guía inteligente en seguros</p>
      </header>
      <ConsentGate compact>
        {(granted) => (
          <Conversations
            selection={selection}
            canRun={granted}
            benefitContext={params.get("benefitId") ?? undefined}
          />
        )}
      </ConsentGate>
    </div>
  );
}
