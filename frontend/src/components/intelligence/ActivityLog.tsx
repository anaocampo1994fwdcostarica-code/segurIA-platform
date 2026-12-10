// Hechos verificables de una respuesta: qué áreas intervinieron, qué consultó y cómo terminó.
// Nunca muestra razonamiento del modelo. Lo que la respuesta no trae no se muestra.
import { useId } from "react";
import type {
  Activity,
  Citation,
  ReplyMode,
  ReplyStatus,
  StopReason,
} from "../../services/intelligenceService";
import { areaLabel, MODE_LABELS, STOP_LABELS } from "./labels";

const MEMORY_TOOLS = ["consultar_memoria", "recuperar_analisis_anterior"];

const agentName = areaLabel;

export default function ActivityLog({
  activity = [],
  mode,
  status,
  stopReason,
  citations,
}: {
  activity?: Activity[];
  mode: ReplyMode;
  status?: ReplyStatus;
  stopReason?: StopReason;
  /** Se omite cuando el tipo de respuesta no tiene citas. */
  citations?: Citation[];
}) {
  const titleId = useId();
  const agents = [...new Set(activity.map((item) => agentName(item.agent)))];
  // Una misma fuente citada en varios puntos cuenta una sola vez.
  const sources =
    citations && new Set(citations.map((c) => `${c.type}:${c.id}`)).size;
  // El agente pudo terminar y aun así su texto no superar la validación.
  const ending =
    stopReason === "final" && status === "blocked_by_validator"
      ? "Terminó, pero el texto no superó la verificación"
      : stopReason && STOP_LABELS[stopReason];
  // La herramienta se registra aunque no haya recuerdos: solo consta la consulta.
  const memory = activity.some((item) => MEMORY_TOOLS.includes(item.tool))
    ? "Consultó la memoria"
    : "No consultó la memoria";
  const facts: Array<[string, string | undefined]> = [
    ["Áreas que intervinieron", agents.join(", ")],
    ["Memoria", activity.length > 0 ? memory : undefined],
    [
      "Fuentes citadas",
      sources === undefined ? undefined : String(sources || "Ninguna"),
    ],
    ["Modo", MODE_LABELS[mode]],
    ["Estado de la respuesta", ending],
  ];

  return (
    <details className="ai-trace">
      <summary id={titleId}>Cómo se obtuvo esta respuesta</summary>
      <dl>
        {facts.map(([term, value]) =>
          value ? (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{value}</dd>
            </div>
          ) : null,
        )}
      </dl>
      {activity.length > 0 && (
        <details className="ai-activity">
          <summary>Consultas realizadas ({activity.length})</summary>
          <ul>
            {activity.map((item, index) => (
              <li key={`${item.tool}-${index}`}>
                {item.label}{" "}
                <span className="ds-note">· {agentName(item.agent)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </details>
  );
}
