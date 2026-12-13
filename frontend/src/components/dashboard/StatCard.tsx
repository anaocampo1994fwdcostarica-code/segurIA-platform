import { Link } from "react-router-dom";
import { Card } from "../design-system";
import Icon, { type IconName } from "../private/Icon";

/** Indicador de un servicio existente; la cifra siempre viene del backend. */
export default function StatCard({
  icon,
  label,
  value,
  hint,
  to,
  linkLabel,
}: {
  icon: IconName;
  label: string;
  value: number | string;
  hint: string;
  to?: string;
  linkLabel?: string;
}) {
  return (
    <Card className="stat-card">
      <span className="icon-badge">
        <Icon name={icon} />
      </span>
      <p className="stat-card__label">{label}</p>
      <p
        className={`stat-card__value${typeof value === "string" ? " stat-card__value--text" : ""}`}
      >
        {value}
      </p>
      <p className="stat-card__hint">{hint}</p>
      {to && (
        <Link className="stat-card__link" to={to}>
          {linkLabel}
          <Icon name="arrow" />
        </Link>
      )}
    </Card>
  );
}
