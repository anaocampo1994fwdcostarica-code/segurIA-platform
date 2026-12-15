import { useEffect, useId, useRef, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import type { ClaimTracking } from "../../services/claimsService";
import { formatDate } from "../../utils/format";
import { Alert, Button } from "../design-system";
import StatusBadge from "../design-system/StatusBadge";
import Icon from "../private/Icon";
import {
  NO_TRACKING_NUMBER,
  amountToReceive,
  approvalDate,
  badgeTone,
  claimDate,
  moneyOrDash,
} from "./claimDisplay";
import {
  CARE_TYPE_ICONS,
  claimStatusLabel,
  claimStatusTone,
} from "./claimLabels";
import { useDocumentDownload } from "./useDocumentDownload";

/** Panel compacto del reembolso seleccionado; el trámite completo se abre aparte. */
export default function ClaimSidePanel({
  claim,
  focusOnOpen,
  onClose,
  onFull,
}: {
  claim: ClaimTracking;
  /** En móvil el panel ocupa la pantalla: el foco entra al abrirlo. */
  focusOnOpen: boolean;
  onClose: () => void;
  onFull: () => void;
}) {
  const titleId = useId();
  const panelRef = useRef<HTMLElement>(null);
  const downloads = useDocumentDownload();
  useEffect(() => {
    if (focusOnOpen) panelRef.current?.focus();
  }, [focusOnOpen, claim.id]);

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    onClose();
  }
  const approved = approvalDate(claim);
  const rows: Array<[string, string]> = [
    ["Fecha de solicitud", formatDate(claimDate(claim))],
    ["Monto solicitado", moneyOrDash(claim.amountRequested, claim.currency)],
    ["Monto aprobado", moneyOrDash(claim.amountApproved, claim.currency)],
    ["Monto por recibir", moneyOrDash(amountToReceive(claim), claim.currency)],
    ...(approved
      ? ([["Fecha de aprobación", formatDate(approved)]] as Array<
          [string, string]
        >)
      : []),
  ];

  return (
    <aside
      ref={panelRef}
      className="claims-panel-side"
      aria-label="Detalle del reembolso"
      tabIndex={-1}
      onKeyDown={onKeyDown}
    >
      <header className="claims-panel-side__head">
        <h2 id={titleId}>{claim.trackingNumber ?? NO_TRACKING_NUMBER}</h2>
        <StatusBadge tone={badgeTone(claimStatusTone(claim.status))}>
          {claimStatusLabel(claim.status)}
        </StatusBadge>
        <button
          type="button"
          className="claims-panel-side__close"
          aria-label="Cerrar detalle"
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </header>
      <p className="claims-panel-side__service">
        <Icon name={CARE_TYPE_ICONS[claim.careType] ?? "care-other"} />
        <span>
          <strong>{claim.careLabel}</strong>
          {claim.title && claim.title !== claim.careLabel && (
            <small>{claim.title}</small>
          )}
        </span>
      </p>
      <dl className="claims-panel-side__facts">
        {rows.map(([term, value]) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <section aria-labelledby={`${titleId}-docs`}>
        <h3 id={`${titleId}-docs`} className="claims-panel-side__docs-title">
          <Icon name="paperclip" />
          Documentos ({claim.documents.length})
        </h3>
        {claim.documents.length === 0 ? (
          <p className="claims-muted">
            Este reembolso aún no tiene documentos.
          </p>
        ) : (
          <ul className="claims-panel-side__docs">
            {claim.documents.map((doc) => (
              <li key={doc.id}>
                <Icon name="document" />
                <span className="claims-panel-side__filename">
                  {doc.filename}
                </span>
                <button
                  type="button"
                  className="claims-panel-side__download"
                  aria-label={`Descargar ${doc.filename}`}
                  aria-disabled={downloads.busyId !== null}
                  aria-busy={downloads.busyId === doc.id}
                  onClick={() => void downloads.download(doc.id, doc.filename)}
                >
                  <Icon name="download" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {downloads.error && <Alert tone="error">{downloads.error}</Alert>}
      </section>
      <div className="claims-panel-side__actions">
        <Link
          className="ds-button ds-button--secondary ds-button--md claims-linkbutton"
          to={`/asegurado/documentos?reembolso=${encodeURIComponent(claim.id)}`}
        >
          <Icon name="external" />
          Ver documentos del trámite
        </Link>
        <Button type="button" onClick={onFull}>
          Ver trámite completo
        </Button>
      </div>
    </aside>
  );
}
