import type { ClaimTracking } from "../../services/claimsService";
import { formatDate, formatMoney } from "../../utils/format";
import ClaimStatusChip from "./ClaimStatusChip";

export default function ClaimsList({
  items,
  selectedId,
  onSelect,
}: {
  items: ClaimTracking[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <ul className="claims-cards" aria-label="Lista de reembolsos">
      {items.map((claim) => (
        <li key={claim.id}>
          <button
            type="button"
            className="claims-card"
            aria-current={claim.id === selectedId ? "true" : undefined}
            onClick={() => onSelect(claim.id)}
          >
            <span className="claims-card__top">
              <strong>{claim.careLabel}</strong>
              <ClaimStatusChip status={claim.status} />
            </span>
            <span className="claims-card__meta">
              N.º de seguimiento:{" "}
              {claim.trackingNumber ?? "Pendiente de asignar"}
            </span>
            <span className="claims-card__meta">
              Presentado:{" "}
              {claim.submittedOn
                ? formatDate(claim.submittedOn)
                : "Sin presentar"}
            </span>
            <span className="claims-card__amounts">
              <span>
                Solicitado
                <strong>
                  {formatMoney(claim.amountRequested, claim.currency)}
                </strong>
              </span>
              <span>
                Recibido
                <strong>
                  {formatMoney(claim.amountReceived, claim.currency)}
                </strong>
              </span>
            </span>
            <span className="claims-card__more">Ver detalle</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
