// Estado de la revisión documental de cada documento (Mis documentos).
import { Badge } from "../design-system";
import type { DocumentInsightItem, InsightStatus } from "../../types/insights";
import { formatDateTime } from "../../utils/format";

const LABELS: Record<
  InsightStatus,
  [string, "info" | "success" | "warning" | "error"]
> = {
  ready: ["Revisado", "success"],
  queued: ["En proceso", "info"],
  not_started: ["Sin revisar", "info"],
  waiting_user: ["Requiere su confirmación", "warning"],
  unavailable: ["No disponible", "warning"],
  failed: ["No se completó", "error"],
};

export default function DocumentReviewStatus({
  item,
}: {
  item: DocumentInsightItem;
}) {
  const [defaultLabel, tone] = LABELS[item.status];
  // En un trámite la espera puede deberse a otras causas y el servidor no envía el motivo.
  const label =
    item.status === "waiting_user" && item.context.type === "claim"
      ? "Pendiente"
      : defaultLabel;
  return (
    <p>
      Revisión documental: <Badge tone={tone}>{label}</Badge>
      {item.mode === "simulated" && (
        <>
          {" "}
          <Badge tone="warning">Simulado</Badge>
        </>
      )}
      {item.mode === "none" && (
        <span className="ds-note">
          {" "}
          · Sin modelo de inteligencia artificial
        </span>
      )}
      {item.reviewedAt && (
        <span className="ds-note"> · {formatDateTime(item.reviewedAt)}</span>
      )}
    </p>
  );
}
