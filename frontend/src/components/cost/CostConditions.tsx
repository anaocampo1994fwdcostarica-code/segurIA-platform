// «Condiciones identificadas en su póliza»: cada una con su estado, fuente y página.
import type { CostCondition, FactStatus } from "../../services/costService";
import { conditionValue, STATUS_LABELS, type Currency } from "./costFormat";

function Row({ item, currency }: { item: CostCondition; currency: Currency }) {
  const value = conditionValue(item, currency);
  const label = item.userEntered
    ? "Dato ingresado por usted"
    : STATUS_LABELS[item.status as FactStatus];
  // Sin repetir lo que ya dice el valor ni el estado.
  const notes = [
    item.userEntered
      ? "Dato ingresado por usted"
      : item.status === "identified" ||
          (item.status === "not_found" && item.text)
        ? null
        : label,
    item.text && item.text !== value && item.text !== `${item.value} %`
      ? item.text
      : null,
  ].filter((note): note is string => Boolean(note));
  const source = item.page
    ? `Fuente: póliza · Página ${item.page}`
    : item.userEntered
      ? "Fuente: dato ingresado por usted"
      : "Fuente: no consta en el documento";
  return (
    <div className="cost-condition">
      <div className="cost-condition__line">
        <dt>{item.label}</dt>
        <dd className={value === null ? "is-missing" : undefined}>
          {value ?? "No consta"}
        </dd>
      </div>
      {notes.length > 0 && (
        <p className="cost-condition__note">{notes.join(" · ")}</p>
      )}
      <details className="cost-condition__source">
        <summary>{source}</summary>
        {item.quote && <blockquote>{item.quote}</blockquote>}
        {item.contractual != null && item.userEntered && (
          <p>
            Deducible anual del contrato:{" "}
            {conditionValue(
              { ...item, value: item.contractual, userEntered: false },
              currency,
            )}
          </p>
        )}
      </details>
    </div>
  );
}

export default function CostConditions({
  conditions,
  currency,
  demo,
}: {
  conditions: CostCondition[];
  currency: Currency;
  demo: boolean;
}) {
  return (
    <section className="cost-block" aria-labelledby="cost-conditions-title">
      <h2 id="cost-conditions-title">Condiciones identificadas en su póliza</h2>
      <dl className="cost-conditions">
        {conditions.map((item) => (
          <Row key={item.key} item={item} currency={currency} />
        ))}
      </dl>
      {demo && (
        <p className="cost-fine">
          Condiciones ficticias para ilustrar el diseño.
        </p>
      )}
    </section>
  );
}
