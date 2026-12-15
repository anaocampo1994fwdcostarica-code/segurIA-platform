// Historial de uso de IA del titular, con etiquetas comprensibles (sin ids ni nombres técnicos).
import { Card } from "../design-system";
import type { useResource } from "../../hooks/useResource";
import type { Interaction } from "../../services/intelligenceService";
import LoadState from "./LoadState";
import { areaLabel, STATUS_LABELS } from "./labels";
import { formatDateTime } from "../../utils/format";

/** Cómo se respondió; un fallo del modelo no se rotula como respuesta suya. */
function origin(item: Interaction) {
  if (item.mode === "none" || item.promptVersion === "sin-llamada")
    return "Sin modelo (determinista)";
  if (item.mode !== "live") return "Simulado";
  return item.status === "provider_error"
    ? "No se completó"
    : "Modelo (DeepSeek)";
}

export default function UsageHistory({
  history,
}: {
  history: ReturnType<typeof useResource<{ interactions: Interaction[] }>>;
}) {
  return (
    <Card aria-labelledby="usage-history-title">
      <h2 id="usage-history-title">Historial de uso de IA</h2>
      <p>
        Sus consultas y cómo se respondió cada una. Las marcadas «Modelo
        (DeepSeek)» enviaron datos a un tercero; una consulta con modelo que no
        se completó también pudo haberlos enviado.
      </p>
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
