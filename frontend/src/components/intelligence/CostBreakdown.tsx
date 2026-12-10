// Desglose de una estimación determinista, compartido por CostAdvisor y SeguroChat.
import type { CostCalculation } from "../../services/intelligenceService";
import { formatMoney } from "../../utils/format";

const ROWS = [
  ["amount", "Monto del gasto"],
  ["deductibleApplied", "Deducible aplicado"],
  ["copayApplied", "Copago aplicado"],
  ["excessOverLimit", "Excedente sobre el tope"],
  ["estimatedInsurer", "Estimado a cargo de la aseguradora"],
  ["estimatedOutOfPocket", "Estimado a su cargo"],
] as const;

export default function CostBreakdown({
  calculation,
}: {
  calculation: CostCalculation;
}) {
  return (
    <>
      <dl className="insurance-details">
        {ROWS.map(([key, label]) => (
          <div key={key} className="ai-row">
            <dt>{label}</dt>
            <dd>{formatMoney(calculation[key], calculation.currency)}</dd>
          </div>
        ))}
      </dl>
      <p>
        <strong>Supuesto de cálculo:</strong> primero se resta el deducible,
        luego el copago y por último se aplica el tope. Su póliza puede usar
        otro orden.
      </p>
    </>
  );
}
