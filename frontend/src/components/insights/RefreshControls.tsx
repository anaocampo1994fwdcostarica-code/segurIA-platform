// Botón explícito «Actualizar análisis». Nada se solicita al abrir o recargar la pantalla;
// «Revisar si ya terminó» solo vuelve a leer lo guardado, sin pedir un análisis nuevo.
import { Alert, Button } from "../design-system";
import type { InsightView } from "../../types/insights";
import { refreshLabel } from "./insightLabels";

export default function RefreshControls({
  views,
  busy,
  error,
  onRefresh,
  onCheck,
  note,
}: {
  views: ReadonlyArray<InsightView<unknown>>;
  busy: boolean;
  error: string | null;
  onRefresh: () => void;
  onCheck?: () => void;
  note?: string;
}) {
  const canRequest = views.some((view) => view.canRequest);
  const queued = views.some((view) => view.status === "queued");
  return (
    <div className="ai-stack">
      <div className="insurance-actions">
        {canRequest && !queued && (
          <Button
            type="button"
            variant="secondary"
            loading={busy}
            onClick={onRefresh}
          >
            {refreshLabel(views)}
          </Button>
        )}
        {queued && onCheck && (
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={onCheck}
          >
            Revisar si ya terminó
          </Button>
        )}
      </div>
      {busy && (
        <p role="status">
          Preparando el análisis. Puede tardar hasta un minuto y medio; no
          cierre esta página.
        </p>
      )}
      {note && <p className="ds-note">{note}</p>}
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}
