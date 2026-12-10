// Historial de uso de IA del titular, con etiquetas comprensibles (sin ids ni nombres técnicos).
import { Card } from "../design-system";
import type { useResource } from "../../hooks/useResource";
import type { Interaction } from "../../services/intelligenceService";
import LoadState from "./LoadState";
import { areaLabel, STATUS_LABELS } from "./labels";
import { formatDateTime } from "../../utils/format";

function origin(item: Interaction) {
  if (item.mode === "none" || item.promptVersion === "sin-llamada")
    return "Preparado por SegurIA, sin modelo de IA";
  if (item.mode === "simulated") return "Simulado";
  if (item.status === "provider_error") return "El servicio no respondió";
  return "Procesado con inteligencia artificial";
}

export default function UsageHistory({
  history,
}: {
  history: ReturnType<typeof useResource<{ interactions: Interaction[] }>>;
}) {
  return (
    <Card aria-labelledby="usage-history-title">
      <h2 id="usage-history-title">Historial de uso de IA</h2>
      <p>Las veces que SegurIA usó inteligencia artificial para atenderle.</p>
      {!history.data ? (
        <LoadState
          error={history.error}
          label="Cargando historial"
          onRetry={() => void history.reload()}
        />
      ) : history.data.interactions.length === 0 ? (
        <p>Todavía no hay consultas registradas.</p>
      ) : (
        <ul className="ai-list" aria-label="Historial de uso de IA">
          {history.data.interactions.map((item) => (
            <li key={item.id}>
              <strong>{areaLabel(item.agent)}</strong>
              <span>
                {STATUS_LABELS[item.status] ?? "Registrada"} · {origin(item)} ·{" "}
                {formatDateTime(item.createdAt)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
