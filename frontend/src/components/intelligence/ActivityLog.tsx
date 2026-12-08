// Acciones verificables que ejecutaron los agentes. Nunca muestra razonamiento del modelo.
import type { Activity } from "../../services/intelligenceService";
import { AGENT_NAMES } from "./labels";

export default function ActivityLog({ activity }: { activity?: Activity[] }) {
  if (!activity?.length) return null;
  return (
    <details className="ai-activity">
      <summary>Acciones realizadas ({activity.length})</summary>
      <ul>
        {activity.map((item, index) => (
          <li key={`${item.tool}-${index}`}>
            {item.label}{" "}
            <span className="ds-note">
              · {AGENT_NAMES[item.agent] ?? item.agent}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
