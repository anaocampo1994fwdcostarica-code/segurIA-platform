// FinancialInsights: indicadores calculados por SegurIA y, si la hay, su explicación.
import { Alert } from "../design-system";
import type { FinancialInsights } from "../../services/financeService";
import ActivityLog from "./ActivityLog";
import ModeNotice from "./ModeNotice";

const SOURCES = {
  currencies: "totales por moneda",
  monthly: "movimientos por mes",
} as const;

export default function FinancialInsightsResult({
  reply,
}: {
  reply: FinancialInsights;
}) {
  const { metrics, observations } = reply;
  return (
    <div className="ai-stack phase-agent">
      <h3>FinancialInsights</h3>
      <ModeNotice
        calculation
        mode={reply.mode}
        status={reply.status}
        notice={reply.notice}
      />
      {reply.status === "insufficient_info" && reply.notice && (
        <p role="note">{reply.notice}</p>
      )}
      {reply.status === "blocked_by_validator" && (
        <Alert tone="warning">
          La explicación se descartó porque no superó la validación.
        </Alert>
      )}
      {reply.status === "insufficient_info" && (
        <Alert tone="info">No hay información suficiente para explicar.</Alert>
      )}
      {metrics.currencies.length === 0 ? (
        <p>No hay movimientos en el período consultado.</p>
      ) : (
        <ul aria-label="Indicadores calculados">
          {metrics.currencies.map((item) => (
            <li key={item.currency}>
              {item.currency}: gastos {item.expenses} · reembolsos recibidos{" "}
              {item.reimbursementsReceived}
            </li>
          ))}
        </ul>
      )}
      {reply.summary && <p>{reply.summary}</p>}
      {observations.length > 0 && (
        <ul aria-label="Observaciones">
          {observations.map((item, index) => (
            <li key={index}>
              {item.statement}{" "}
              <span className="ds-note">(fuente: {SOURCES[item.source]})</span>
            </li>
          ))}
        </ul>
      )}
      <ActivityLog
        activity={reply.activity}
        mode={reply.mode}
        status={reply.status}
        stopReason={reply.stopReason}
      />
      <p className="ds-note">{reply.disclaimer}</p>
    </div>
  );
}
