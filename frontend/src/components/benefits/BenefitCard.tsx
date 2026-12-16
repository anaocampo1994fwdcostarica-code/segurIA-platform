// Tarjeta de un beneficio leído del PDF. Solo muestra lo que el documento dice; lo derivado
// (cobertura por coaseguro, disponibles) va rotulado como tal.
import type { BenefitOverviewItem } from "../../services/intelligenceService";
import { coverageView, NOT_IN_DOCUMENT } from "./benefitView";
import { keepAmounts } from "../../utils/format";
import BenefitIcon from "./BenefitIcon";
import ConfirmationBadge from "../insights/ConfirmationBadge";

export default function BenefitCard({
  benefit,
  onOpen,
}: {
  benefit: BenefitOverviewItem;
  onOpen: () => void;
}) {
  const { limit, usage } = benefit;
  const cover = coverageView(benefit.coverage);
  const counted = limit?.kind === "count" ? limit : null;
  const share =
    counted && usage.used != null && counted.quantity
      ? Math.min(100, Math.round((usage.used / counted.quantity) * 100))
      : 0;
  // Sin límite propio, la primera condición del documento (no la lista de lo que «incluye») dice algo útil.
  const condition = benefit.conditions.find(
    (text) => !/^incluye:/i.test(text.trim()),
  );
  const titleId = `benefit-${benefit.key}`;
  return (
    <article className="benefit-card" aria-labelledby={titleId}>
      <header className="benefit-card__top">
        <span className="benefit-card__icon">
          <BenefitIcon name={benefit.name} />
        </span>
        <div className="benefit-card__title">
          <h3 id={titleId}>{keepAmounts(benefit.name)}</h3>
          {counted && <p>{keepAmounts(counted.text)}</p>}
          {benefit.optional && (
            <p className="benefit-card__tag">Opcional · con prima adicional</p>
          )}
        </div>
        <div className="benefit-card__coverage">
          <strong className={cover.compact ? "is-compact" : undefined}>
            {cover.value}
          </strong>
          <span>Cobertura</span>
          {cover.notes.map((note) => (
            <small key={note}>{note}</small>
          ))}
        </div>
      </header>

      {counted ? (
        <div className="benefit-card__usage">
          <div
            className="benefit-card__bar"
            role="progressbar"
            aria-label={`Uso registrado de ${benefit.name}`}
            aria-valuemin={0}
            aria-valuemax={counted.quantity}
            aria-valuenow={Math.min(usage.used ?? 0, counted.quantity ?? 0)}
            aria-valuetext={`${usage.used ?? 0} de ${counted.quantity} registrados`}
          >
            <span style={{ width: `${share}%` }} />
          </div>
          <dl className="benefit-card__figures">
            <div>
              <dt>Contratadas</dt>
              <dd>{counted.quantity}</dd>
            </div>
            <div>
              <dt>Utilizadas</dt>
              <dd>{usage.used ?? 0}</dd>
            </div>
            <div>
              <dt>Disponibles estimadas</dt>
              <dd className="is-available">{usage.available ?? 0}</dd>
            </div>
          </dl>
          <p className="benefit-card__hint">
            Utilizadas: los usos que usted registró.
          </p>
        </div>
      ) : (
        <dl className="benefit-card__figures benefit-card__figures--single">
          <div>
            <dt>{limit?.kind === "money" ? "Límite" : "Condición"}</dt>
            <dd className="is-text">
              {limit
                ? keepAmounts(limit.text)
                : condition
                  ? keepAmounts(condition)
                  : NOT_IN_DOCUMENT}
            </dd>
          </div>
        </dl>
      )}

      {benefit.confirmation && (
        <p>
          <ConfirmationBadge value={benefit.confirmation} />
        </p>
      )}

      <footer className="benefit-card__foot">
        <span>
          {benefit.quoteVerified ? "Cita verificada" : "Cita sin verificar"} ·
          página {benefit.page}
        </span>
        <button type="button" onClick={onOpen}>
          Ver condiciones
          <span className="a11y-sr-only">: {benefit.name}</span>
          <span aria-hidden="true"> ›</span>
        </button>
      </footer>
    </article>
  );
}
