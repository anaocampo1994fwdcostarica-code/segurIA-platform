import type { ClaimTracking } from "../../services/claimsService";
import { formatDate, formatDateTime, formatMoney } from "../../utils/format";
import { claimStatusLabel } from "./claimLabels";

/** Historial de estados y pagos registrados. */
export default function ClaimTrackingTab({ claim }: { claim: ClaimTracking }) {
  return (
    <div className="claims-stack">
      <section aria-labelledby={`hist-${claim.id}`}>
        <h3 id={`hist-${claim.id}`}>Historial</h3>
        {claim.history.length === 0 ? (
          <p className="claims-muted">Aún no hay movimientos registrados.</p>
        ) : (
          <ol className="claims-timeline">
            {claim.history.map((step) => (
              <li key={step.id}>
                <time dateTime={step.occurredAt}>
                  {formatDateTime(step.occurredAt)}
                </time>
                <strong>
                  {step.fromStatus
                    ? `${claimStatusLabel(step.fromStatus)} → `
                    : ""}
                  {claimStatusLabel(step.toStatus)}
                </strong>
                {step.note && <p>{step.note}</p>}
              </li>
            ))}
          </ol>
        )}
      </section>
      <section aria-labelledby={`pay-${claim.id}`}>
        <h3 id={`pay-${claim.id}`}>Pagos recibidos</h3>
        {claim.receipts.length === 0 ? (
          <p className="claims-muted">Aún no ha registrado pagos recibidos.</p>
        ) : (
          <ul className="claims-docs">
            {claim.receipts.map((receipt) => (
              <li key={receipt.id}>
                <strong>{formatMoney(receipt.amount, receipt.currency)}</strong>
                <span>
                  {formatDate(receipt.receivedOn)}
                  {receipt.reference ? ` · Ref. ${receipt.reference}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
