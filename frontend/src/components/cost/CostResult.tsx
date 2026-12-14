// «Resultado de su estimación»: cuánto cubre el seguro, cuánto paga la persona y por qué.
import type { ReactNode } from "react";
import type { CostCalculation } from "../../services/costService";
import { LINE_LABELS, money } from "./costFormat";

export default function CostResult({
  calculation,
  warnings,
  partial,
  children,
}: {
  calculation: CostCalculation;
  warnings: string[];
  partial: boolean;
  children?: ReactNode;
}) {
  const { currency, advance } = calculation;
  const reimbursement = advance !== null;
  const share = Math.max(0, Math.min(100, calculation.share));
  return (
    <section
      className="cost-result"
      aria-labelledby="cost-result-title"
      aria-live="polite"
    >
      <h2 id="cost-result-title">Resultado de su estimación</h2>
      {reimbursement && (
        <div className="cost-result__advance">
          <span>Monto que debo adelantar</span>
          <strong>{money(advance, currency)}</strong>
        </div>
      )}
      <div className="cost-result__cards">
        <div className="cost-result__card is-insurer">
          <span>
            {reimbursement ? "Reembolso estimado" : "Pagaría la aseguradora"}
          </span>
          <strong>{money(calculation.insurerPays, currency)}</strong>
        </div>
        <div className="cost-result__card">
          <span>Gasto final a su cargo</span>
          <strong>{money(calculation.patientPays, currency)}</strong>
        </div>
      </div>
      <div
        className="cost-result__bar"
        role="img"
        aria-label={`La aseguradora cubriría ${share} % y usted ${(100 - share).toFixed(2).replace(/\.?0+$/, "")} % del costo`}
      >
        <span style={{ width: `${share}%` }} />
      </div>
      <h3>¿Por qué debo pagar este monto?</h3>
      <dl className="cost-result__why">
        {calculation.lines.map((line) => (
          <div key={line.key}>
            <dt>{LINE_LABELS[line.key]}</dt>
            <dd>{money(line.amount, currency)}</dd>
          </div>
        ))}
        <div className="is-total">
          <dt>Total a su cargo</dt>
          <dd>{money(calculation.patientPays, currency)}</dd>
        </div>
      </dl>
      {partial && (
        <p className="cost-result__partial">
          Resultado parcial: revise los avisos.
        </p>
      )}
      {warnings.length > 0 && (
        <ul className="cost-result__warnings">
          {warnings.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      )}
      <p className="cost-fine">
        Estimación orientativa, sujeta a las condiciones de su seguro y a la
        evaluación de la aseguradora.
      </p>
      {children}
    </section>
  );
}
