import type { ReactNode } from "react";
import type { ClaimsSummary } from "../../services/claimsService";
import { formatMoney } from "../../utils/format";
import { APPROVED_PENDING_FORMULA } from "./claimLabels";

type Field =
  "totalRequested" | "totalReceived" | "openRequested" | "approvedPending";

function Indicator({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <li className="claims-strip__item">
      <span className="claims-strip__title">{title}</span>
      {children}
      {note && <small>{note}</small>}
    </li>
  );
}

/** Un importe por moneda: CRC y USD nunca se suman entre sí. */
function Amounts({ summary, field }: { summary: ClaimsSummary; field: Field }) {
  const rows = summary.byCurrency.length
    ? summary.byCurrency
    : [{ currency: "CRC" as const, [field]: "0.00" }];
  return (
    <div className="claims-strip__values">
      {rows.map((row) => (
        <strong key={row.currency}>
          {formatMoney(
            (row as Record<string, string>)[field] ?? "0.00",
            row.currency,
          )}
        </strong>
      ))}
    </div>
  );
}

export default function ClaimsSummaryCards({
  summary,
}: {
  summary: ClaimsSummary;
}) {
  return (
    <ul className="claims-strip" aria-label="Indicadores de sus reembolsos">
      <Indicator
        title="Total solicitado"
        note="Todos sus reembolsos registrados"
      >
        <Amounts summary={summary} field="totalRequested" />
      </Indicator>
      <Indicator title="Dinero recibido" note="Pagos que usted registró">
        <Amounts summary={summary} field="totalReceived" />
      </Indicator>
      <Indicator
        title="Monto solicitado en trámites abiertos"
        note="No incluye montos ya aprobados pendientes de pago"
      >
        <Amounts summary={summary} field="openRequested" />
      </Indicator>
      <Indicator
        title="Aprobado pendiente de pago"
        note={APPROVED_PENDING_FORMULA}
      >
        <Amounts summary={summary} field="approvedPending" />
      </Indicator>
      <Indicator title="Reembolsos pagados" note="Pagados por completo">
        <div className="claims-strip__values">
          <strong>
            {summary.paidCount} de {summary.totalCount}
          </strong>
        </div>
      </Indicator>
    </ul>
  );
}
