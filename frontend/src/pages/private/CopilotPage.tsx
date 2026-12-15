// M04 SegurIA Asistente: conversaciones sobre una versión de póliza propia, con citas.
// (El nombre del archivo, la ruta y los endpoints conservan «copilot» por compatibilidad.)
import { Link, useSearchParams } from "react-router-dom";
import ChatConsentGate from "../../components/intelligence/ChatConsentGate";
import Conversations from "../../components/intelligence/Conversations";
import AssistantAvatar from "../../components/intelligence/AssistantAvatar";
import { usePolicySelection } from "../../hooks/usePolicySelection";
import { findAgent } from "../../components/agents/catalog";

const chatAgent = findAgent("seguro_chat")!;

export default function CopilotPage() {
  const [params] = useSearchParams();
  const selection = usePolicySelection(
    params.get("policyId") ?? "",
    params.get("versionId") ?? "",
  );
  return (
    <div className="insurance-page ai-page assistant-page segurochat-page">
      <ChatConsentGate>
        {({ granted, canRequest, requestConsent, cancelCount }) => (
          <>
            <header className="assistant-header">
              <AssistantAvatar large />
              <div>
                <h1>{chatAgent.title}</h1>
                <small className="agent-technical-name">
                  Agente: {chatAgent.name}
                </small>
                <p>Tu guía inteligente en seguros</p>
              </div>
              {granted && (
                <Link
                  className="assistant-consent-status"
                  to="/asegurado/privacidad#inteligencia-artificial"
                >
                  Procesamiento con IA autorizado
                </Link>
              )}
            </header>
            <Conversations
              selection={selection}
              canRun={granted}
              canRequestConsent={canRequest}
              onNeedConsent={requestConsent}
              consentCancelCount={cancelCount}
              benefitContext={params.get("benefitId") ?? undefined}
            />
          </>
        )}
      </ChatConsentGate>
    </div>
  );
}
