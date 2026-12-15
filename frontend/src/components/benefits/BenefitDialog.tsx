// Condiciones de un beneficio: texto literal del documento, su página y, si la persona ya lo
// tiene registrado, su seguimiento de uso.
import { useEffect } from "react";
import { Link } from "react-router-dom";
import type { BenefitOverviewItem } from "../../services/intelligenceService";
import { keepAmounts } from "../../utils/format";
import BenefitUsageTracker from "../../pages/private/BenefitUsageTracker";
import ConfirmationBadge from "../insights/ConfirmationBadge";
import { coverageView, NOT_IN_DOCUMENT } from "./benefitView";

export default function BenefitDialog({
  benefit,
  policyId,
  versionId,
  onClose,
}: {
  benefit: BenefitOverviewItem;
  policyId: string;
  versionId: string;
  onClose: () => void;
}) {
  // Al cerrar, el foco vuelve al botón que abrió el detalle.
  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    return () => trigger?.focus?.();
  }, []);
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);
  const cover = coverageView(benefit.coverage);
  const chat = new URLSearchParams({ policyId, versionId });
  if (benefit.usage.benefitId) chat.set("benefitId", benefit.usage.benefitId);
  return (
    <div
      className="benefits-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="benefits-detail"
        role="dialog"
        aria-modal="true"
        aria-label={`Condiciones de ${benefit.name}`}
      >
        <button
          className="benefits-close"
          type="button"
          autoFocus
          onClick={onClose}
          aria-label="Cerrar detalle"
        >
          ×
        </button>
        <h2>{keepAmounts(benefit.name)}</h2>
        <p>
          Cita verificada · página {benefit.page}
          {benefit.optional ? " · Opcional, con prima adicional" : ""}
        </p>
        <div className="benefits-detail__grid">
          <div>
            <span>Límite según el documento</span>
            <strong>
              {benefit.limit
                ? keepAmounts(benefit.limit.text)
                : NOT_IN_DOCUMENT}
            </strong>
          </div>
          <div>
            <span>Cobertura</span>
            <strong>{cover.value}</strong>
            {cover.notes.map((note) => (
              <span key={note}>{note}</span>
            ))}
          </div>
        </div>
        {benefit.conditions.length > 0 ? (
          <section>
            <h3>Condiciones indicadas</h3>
            <ul>
              {benefit.conditions.map((condition) => (
                <li key={condition}>{keepAmounts(condition)}</li>
              ))}
            </ul>
          </section>
        ) : (
          <p>
            El documento no indica condiciones adicionales para este beneficio
            en su tabla. Confírmelas con su aseguradora.
          </p>
        )}
        <h3>Origen de la información</h3>
        <ConfirmationBadge value={benefit.confirmation} />
        <blockquote>{keepAmounts(benefit.quote)}</blockquote>
        {benefit.usage.benefitId ? (
          <BenefitUsageTracker
            policyId={policyId}
            benefit={{
              id: benefit.usage.benefitId,
              unit: benefit.limit?.kind === "count" ? benefit.limit.unit : null,
            }}
          />
        ) : (
          benefit.limit?.kind === "count" && (
            <p className="benefits-detail__caution">
              Aún no hay un registro de uso para este beneficio: «Utilizadas»
              cuenta solo lo que usted registre.
            </p>
          )
        )}
        <p>
          <Link to={`/asegurado/copilot?${chat.toString()}`}>
            Consultar a SeguroChat
          </Link>
        </p>
        <p>
          <Link to={`/asegurado/polizas/${policyId}`}>
            Consultar documento de la póliza
          </Link>
        </p>
      </section>
    </div>
  );
}
