import type { ReactNode } from "react";
import type { ClaimTracking } from "../../services/claimsService";
import { normalizeClaim } from "../../services/claimNormalize";
import type { PolicySummary } from "../../services/insuranceService";
import { policyTypeLabel } from "../intelligence/labels";
import { formatDate, formatMoney } from "../../utils/format";
import ClaimStatusChip from "./ClaimStatusChip";
import { APPROVED_PENDING_FORMULA } from "./claimLabels";

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div>
      <dt>{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}

const percentFormat = new Intl.NumberFormat("es-CR", {
  maximumFractionDigits: 1,
});

export default function ClaimSummaryTab({
  claim,
  policy,
}: {
  claim: ClaimTracking;
  policy?: PolicySummary;
}) {
  const finance = normalizeClaim(claim).finance;
  const money = (value: string) => formatMoney(value, claim.currency);
  const percent = Math.min(
    100,
    Math.max(0, Number(finance.recoveredPercent) || 0),
  );
  return (
    <div className="claims-summary-grid">
      <section className="claims-panel" aria-labelledby={`info-${claim.id}`}>
        <h3 id={`info-${claim.id}`}>Información del trámite</h3>
        <dl className="claims-facts">
          <Row term="Tipo de atención">{claim.careLabel}</Row>
          <Row term="Fecha de atención">{formatDate(claim.eventDate)}</Row>
          <Row term="Proveedor">{claim.providerName ?? "No indicado"}</Row>
          <Row term="Fecha de presentación">
            {claim.submittedOn
              ? formatDate(claim.submittedOn)
              : "Sin presentar"}
          </Row>
          <Row term="Número de seguimiento">
            {claim.trackingNumber ?? "Pendiente de asignar"}
          </Row>
          <Row term="Estado actual">
            <ClaimStatusChip status={claim.status} />
          </Row>
          <Row term="Aseguradora">{policy?.insurerName ?? "No indicada"}</Row>
          <Row term="Póliza">
            {policy
              ? `${policyTypeLabel(policy.policyType)} · ${policy.policyNumberMasked}`
              : "Póliza asociada"}
          </Row>
        </dl>
        {claim.description && (
          <p className="claims-fine">Observaciones: {claim.description}</p>
        )}
      </section>
      <section className="claims-panel" aria-labelledby={`fin-${claim.id}`}>
        <h3 id={`fin-${claim.id}`}>Información financiera</h3>
        <dl className="claims-facts">
          <Row term="Costo original (pagado al proveedor)">
            {money(finance.costOriginal)}
            {finance.costSource === "requested" && (
              <small> (estimado con el monto solicitado)</small>
            )}
          </Row>
          <Row term="Monto solicitado">{money(finance.amountRequested)}</Row>
          <Row term="Monto aprobado">
            {finance.amountApproved !== null
              ? money(finance.amountApproved)
              : "Pendiente"}
          </Row>
          <Row term="Monto recibido">{money(finance.amountReceived)}</Row>
          <Row term="Aprobado pendiente de pago">
            {claim.status === "closed"
              ? "Sin saldo: trámite cerrado"
              : finance.approvedPending !== null
                ? money(finance.approvedPending)
                : "Pendiente"}
          </Row>
          <Row
            term={
              finance.unrecoveredIsFinal
                ? "Gasto personal no recuperado"
                : "Gasto personal por ahora no recuperado"
            }
          >
            {money(finance.unrecovered)}
          </Row>
        </dl>
        <p className="claims-fine">{APPROVED_PENDING_FORMULA}</p>
        <div className="claims-progress">
          <div className="claims-progress__label">
            <span id={`pct-${claim.id}`}>Porcentaje recuperado</span>
            <strong>{percentFormat.format(finance.recoveredPercent)} %</strong>
          </div>
          <div
            className="claims-progress__bar"
            role="progressbar"
            aria-labelledby={`pct-${claim.id}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            aria-valuetext={`${percentFormat.format(finance.recoveredPercent)} %`}
          >
            <span style={{ width: `${percent}%` }} />
          </div>
          <small className="claims-fine">Recibido ÷ pagado al proveedor</small>
        </div>
      </section>
    </div>
  );
}
