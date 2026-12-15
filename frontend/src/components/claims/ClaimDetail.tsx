import { useId, useState } from "react";
import { Button } from "../design-system";
import * as claims from "../../services/claimsService";
import type { PolicySummary } from "../../services/insuranceService";
import { policyTypeLabel } from "../intelligence/labels";
import ClaimDocumentsTab from "./ClaimDocumentsTab";
import ClaimGuidanceTab from "./ClaimGuidanceTab";
import ClaimRequirements from "./ClaimRequirements";
import ClaimStatusChip from "./ClaimStatusChip";
import ClaimSummaryTab from "./ClaimSummaryTab";
import ClaimTabs from "./ClaimTabs";
import ClaimTrackingTab from "./ClaimTrackingTab";
import EmailDraftDialog from "./EmailDraftDialog";
import RegisterPaymentDialog from "./RegisterPaymentDialog";
import RegisterSubmissionDialog from "./RegisterSubmissionDialog";
import UpdateTrackingDialog from "./UpdateTrackingDialog";
import {
  canRegisterPayment,
  canRegisterSubmission,
  canUpdateTracking,
  paymentDisabledReason,
  trackingDisabledReason,
} from "./claimRules";

const TABS = [
  { id: "summary", label: "Resumen" },
  { id: "documents", label: "Documentos" },
  { id: "tracking", label: "Seguimiento" },
  { id: "requirements", label: "Requisitos" },
  { id: "guidance", label: "Orientación" },
];
type Dialog = "submission" | "tracking" | "payment" | "email" | null;

export default function ClaimDetail({
  claim,
  policy,
  onChanged,
  onNotice,
  onBack,
}: {
  claim: claims.ClaimTracking;
  policy?: PolicySummary;
  /** Se llama con el reembolso ya actualizado por el servidor. */
  onChanged: (claim: claims.ClaimTracking) => void;
  onNotice: (message: string) => void;
  onBack: () => void;
}) {
  const prefix = useId();
  const [tab, setTab] = useState("summary");
  const [dialog, setDialog] = useState<Dialog>(null);
  const target =
    policy?.currentVersion?.status === "active"
      ? { policyId: claim.policyId, versionId: policy.currentVersion.id }
      : undefined;
  const reasons = [
    trackingDisabledReason(claim),
    paymentDisabledReason(claim),
  ].filter((reason): reason is string => Boolean(reason));
  const done = (message: string) => (updated: claims.ClaimTracking) => {
    setDialog(null);
    onChanged(updated);
    onNotice(message);
  };

  return (
    <article className="claims-detail" aria-labelledby={`${prefix}-title`}>
      <header className="claims-detail__head">
        <button type="button" className="claims-back" onClick={onBack}>
          ← Volver a la lista
        </button>
        <div className="claims-detail__title">
          <div>
            <h2 id={`${prefix}-title`}>{claim.careLabel}</h2>
            <p>
              N.º de seguimiento:{" "}
              <strong>{claim.trackingNumber ?? "Pendiente de asignar"}</strong>
            </p>
            <p>
              {policy?.insurerName ?? "Aseguradora no indicada"}
              {policy
                ? ` · ${policyTypeLabel(policy.policyType)} ${policy.policyNumberMasked}`
                : ""}
            </p>
          </div>
          <ClaimStatusChip status={claim.status} />
        </div>
      </header>
      <div className="claims-detail__body">
        <div
          className="claims-actions"
          role="group"
          aria-label="Acciones del reembolso"
        >
          <Button
            type="button"
            disabled={!canRegisterSubmission(claim)}
            onClick={() => setDialog("submission")}
          >
            Registrar envío
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={!canUpdateTracking(claim)}
            onClick={() => setDialog("tracking")}
          >
            Actualizar seguimiento
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={!canRegisterPayment(claim)}
            onClick={() => setDialog("payment")}
          >
            Registrar pago recibido
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => setDialog("email")}
          >
            Preparar correo de reembolso
          </Button>
        </div>
        {reasons.length > 0 && (
          <ul className="claims-fine claims-reasons">
            {reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        )}
        <ClaimTabs idPrefix={prefix} tabs={TABS} active={tab} onChange={setTab}>
          {tab === "summary" && (
            <ClaimSummaryTab claim={claim} policy={policy} />
          )}
          {tab === "documents" && (
            <ClaimDocumentsTab claim={claim} onChanged={onChanged} />
          )}
          {tab === "tracking" && <ClaimTrackingTab claim={claim} />}
          {tab === "requirements" && (
            <ClaimRequirements claim={claim} onChanged={onChanged} />
          )}
          {tab === "guidance" && (
            <ClaimGuidanceTab claim={claim} target={target} />
          )}
        </ClaimTabs>
      </div>
      {dialog === "submission" && (
        <RegisterSubmissionDialog
          claim={claim}
          onClose={() => setDialog(null)}
          onSaved={done("Envío registrado.")}
        />
      )}
      {dialog === "tracking" && (
        <UpdateTrackingDialog
          claim={claim}
          onClose={() => setDialog(null)}
          onSaved={done("Seguimiento actualizado.")}
        />
      )}
      {dialog === "payment" && (
        <RegisterPaymentDialog
          claim={claim}
          onClose={() => setDialog(null)}
          onSaved={done("Pago recibido registrado.")}
        />
      )}
      {dialog === "email" && (
        <EmailDraftDialog claim={claim} onClose={() => setDialog(null)} />
      )}
    </article>
  );
}
