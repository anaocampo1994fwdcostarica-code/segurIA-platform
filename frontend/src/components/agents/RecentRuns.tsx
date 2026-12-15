// Ejecuciones registradas del asegurado (solo lectura): todas, o las de un agente.
import type { Interaction } from "../../services/intelligenceService";
import LoadState from "../intelligence/LoadState";
import { formatDateTime } from "../../utils/format";
import { findAgent, type AgentId } from "./catalog";

const RUN_STATUS: Record<string, string> = {
  answered: "Respondida",
  insufficient_info: "Información insuficiente",
  blocked_by_validator: "Respuesta descartada",
};
const RUN_MODE: Record<string, string> = {
  simulated: "Simulada",
  none: "Sin modelo",
};

export default function RecentRuns({
  resource,
  agentId,
}: {
  resource: {
    data: { interactions: Interaction[] } | null;
    error: string | null;
    reload: () => Promise<unknown>;
  };
  agentId?: AgentId;
}) {
  const runs = resource.data?.interactions
    .filter((run) => !agentId || run.agent === agentId)
    .slice(0, 8);
  return (
    <section aria-labelledby="runs-title">
      <h2 id="runs-title">Ejecuciones recientes</h2>
      {!runs ? (
        <LoadState
          error={resource.error}
          label="Cargando ejecuciones"
          onRetry={() => void resource.reload()}
        />
      ) : runs.length === 0 ? (
        <p>Aún no hay ejecuciones registradas.</p>
      ) : (
        runs.map((run) => {
          const agent = findAgent(run.agent);
          return (
            <p className="agent-run" key={run.id}>
              <span>
                {agent?.title ?? "Agente"}
                {agent && (
                  <small className="agent-technical-name">
                    Agente: {agent.name}
                  </small>
                )}
              </span>
              <span>
                {RUN_STATUS[run.status] ?? "No se pudo completar"} ·{" "}
                {RUN_MODE[run.mode] ?? "Real"} · {formatDateTime(run.createdAt)}
              </span>
            </p>
          );
        })
      )}
    </section>
  );
}
