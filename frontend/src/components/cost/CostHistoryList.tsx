// Estimaciones calculadas, separadas de los intentos incompletos. No son gastos: no van a Mis finanzas.
import type { CostHistory } from "../../services/costService";
import { formatDate, formatDateTime } from "../../utils/format";
import { money } from "./costFormat";

export default function CostHistoryList({ history }: { history: CostHistory }) {
  return (
    <section className="cost-block" aria-labelledby="cost-history-title">
      <h2 id="cost-history-title">Estimaciones anteriores</h2>
      {history.calculated.length === 0 ? (
        <p>Todavía no ha calculado estimaciones.</p>
      ) : (
        <ul className="cost-history">
          {history.calculated.map((item) => (
            <li key={item.id}>
              <strong>{item.serviceName ?? "Servicio no registrado"}</strong>
              <span>
                {item.serviceDate ? `${formatDate(item.serviceDate)} · ` : ""}
                {item.modality === "out"
                  ? "Fuera de la red · "
                  : item.modality === "in"
                    ? "Dentro de la red · "
                    : ""}
                Costo {money(item.amount, item.currency)}
              </span>
              <span>
                Cobertura estimada {money(item.insurerPays, item.currency)} · A
                su cargo {money(item.patientPays, item.currency)}
              </span>
              <small>{formatDateTime(item.createdAt)}</small>
            </li>
          ))}
        </ul>
      )}
      {history.incomplete.length > 0 && (
        <details className="cost-history__incomplete">
          <summary>
            Intentos incompletos ({history.incomplete.length}): no tienen
            resultado
          </summary>
          <ul>
            {history.incomplete.map((item) => (
              <li key={item.id}>
                {item.serviceName ?? "Intento anterior"} ·{" "}
                {formatDateTime(item.createdAt)}
                {item.missing.length > 0 &&
                  ` · Faltaba: ${item.missing.join(", ")}`}
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="cost-fine">
        Una estimación no es un gasto: no se contabiliza en Mis finanzas.
      </p>
    </section>
  );
}
