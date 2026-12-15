// M05 (ADR 0038): catálogo de orientación; abrirlo solo lee ejecuciones recientes.
import { Link } from "react-router-dom";
import RecentRuns from "../../components/agents/RecentRuns";
import {
  AGENTS,
  AI_BADGE_LABEL,
  OPEN_FLOATING_CHAT_EVENT,
  agentPath,
} from "../../components/agents/catalog";
import {
  Card,
  ScreenHeader,
  StatusBadge,
} from "../../components/design-system";
import Icon from "../../components/private/Icon";
import { useResource } from "../../hooks/useResource";
import * as ai from "../../services/intelligenceService";

export default function AgentsPage() {
  const interactions = useResource(
    ai.listInteractions,
    "No pudimos cargar el estado de las ejecuciones.",
  );

  function openChat() {
    window.dispatchEvent(new CustomEvent(OPEN_FLOATING_CHAT_EVENT));
  }

  return (
    <main className="insurance-page phase-page assistants-page">
      <ScreenHeader
        title="Asistentes de IA"
        description="Herramientas con inteligencia artificial que le ayudan a comprender, planificar y gestionar su seguro."
        icon={<Icon name="sparkles" />}
        action={<StatusBadge tone="info">{AI_BADGE_LABEL}</StatusBadge>}
      />
      <Card className="assistant-directory" aria-label="Asistentes disponibles">
        {AGENTS.map((agent) => (
          <article className="assistant-row" key={agent.id}>
            <span className="assistant-row__icon" aria-hidden="true">
              <Icon name={agent.icon} />
            </span>
            <div className="assistant-row__copy">
              <h2>{agent.title}</h2>
              <p>{agent.description}</p>
              <small>Agente: {agent.name}</small>
            </div>
            {agent.id === "seguro_chat" ? (
              <button
                className="assistant-row__use"
                type="button"
                aria-label={`Usar ${agent.title}`}
                onClick={openChat}
              >
                Usar <Icon name="chevronRight" />
              </button>
            ) : (
              <Link
                className="assistant-row__use"
                to={agentPath(agent.id)}
                aria-label={`Usar ${agent.title}`}
              >
                Usar <Icon name="chevronRight" />
              </Link>
            )}
          </article>
        ))}
      </Card>
      <RecentRuns resource={interactions} />
    </main>
  );
}
