import { Alert } from "../design-system";
import type { CostReply, Target } from "../../services/intelligenceService";
import Citations from "./Citations";
import ModeNotice from "./ModeNotice";

const ROWS = [
  ["amount", "Monto del gasto"],
  ["deductibleApplied", "Deducible aplicado"],
  ["copayApplied", "Copago aplicado"],
  ["excessOverLimit", "Excedente sobre el tope"],
  ["estimatedInsurer", "Estimado a cargo de la aseguradora"],
  ["estimatedOutOfPocket", "Estimado a su cargo"],
] as const;

export default function CostResult({
  reply,
  target,
}: {
  reply: CostReply;
  target: Target;
}) {
  const { calculation } = reply;
  return (
    <div className="ai-stack">
      <ModeNotice mode={reply.mode} />
      <h3>Estimación</h3>
      <dl className="insurance-details">
        {ROWS.map(([key, label]) => (
          <div key={key} className="ai-row">
            <dt>{label}</dt>
            <dd>
              {calculation.currency} {calculation[key]}
            </dd>
          </div>
        ))}
      </dl>
      <p>
        <strong>Supuesto de cálculo:</strong> primero se resta el deducible,
        luego el copago y por último se aplica el tope. Su póliza puede usar
        otro orden.
      </p>
      {reply.status === "provider_error" && (
        <Alert tone="warning">
          El cálculo está completo, pero no se pudo generar la explicación.
        </Alert>
      )}
      {reply.status === "blocked_by_validator" && (
        <Alert tone="warning">
          La explicación se descartó porque no superó la validación.
        </Alert>
      )}
      {reply.explanation.map((text, index) => (
        <p key={index}>{text}</p>
      ))}
      <Citations citations={reply.citations} target={target} />
      <p className="ds-note">{reply.disclaimer}</p>
    </div>
  );
}
