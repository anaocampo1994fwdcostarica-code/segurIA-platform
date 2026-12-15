// M05 (ADR 0038): catálogo de orientación de los ocho agentes. No tiene formularios: cada
// agente se usa en su página, y abrir o recargar este catálogo solo lee las ejecuciones.
import { Link } from "react-router-dom";
import RecentRuns from "../../components/agents/RecentRuns";
import {
  AGENTS,
  AGENT_GROUPS,
  agentPath,
} from "../../components/agents/catalog";
import { Card } from "../../components/design-system";
import { useResource } from "../../hooks/useResource";
import * as ai from "../../services/intelligenceService";

export default function AgentsPage() {
  const interactions = useResource(
    ai.listInteractions,
    "No pudimos cargar el estado de las ejecuciones.",
  );
  return (
    <div className="insurance-page phase-page">
      <p className="private-portal__eyebrow">Mis seguros</p>
      <h1>Agentes IA</h1>
      <p>
        Herramientas para consultar su póliza, trámites y gastos. Las respuestas
        se basan en sus datos y documentos.
      </p>
      {AGENT_GROUPS.map((group) => (
        <section
          key={group.class}
          className="agent-group"
          aria-labelledby={`agents-${group.class}`}
        >
          <h2 id={`agents-${group.class}`}>{group.title}</h2>
          <p>{group.description}</p>
          <div className="agent-grid">
            {AGENTS.filter((agent) => agent.class === group.class).map(
              (agent) => (
                <Card
                  key={agent.id}
                  className="agent-card"
                  aria-labelledby={`agent-${agent.id}`}
                >
                  <h3 id={`agent-${agent.id}`}>{agent.name}</h3>
                  <p>{agent.use}</p>
                  <p>
                    <strong>Entrada:</strong> {agent.input}
                  </p>
                  <p>
                    <strong>Salida:</strong> {agent.output}
                  </p>
                  <p>
                    <strong>Cuándo actúa:</strong> {agent.when}
                  </p>
                  <div className="agent-card__links">
                    <Link to={agentPath(agent.id)}>Abrir {agent.name}</Link>
                    {agent.flow && (
                      <Link to={agent.flow.to}>Ir a {agent.flow.label}</Link>
                    )}
                  </div>
                </Card>
              ),
            )}
          </div>
        </section>
      ))}
      <RecentRuns resource={interactions} />
    </div>
  );
}
