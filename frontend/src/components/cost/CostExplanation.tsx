// Explicación opcional con IA de un cálculo ya hecho. La pide la persona; sin autorización de IA
// se muestra solo el cálculo. La IA no modifica montos.
import { useState } from "react";
import { Link } from "react-router-dom";
import { useAction } from "../../hooks/useAction";
import { useResource } from "../../hooks/useResource";
import * as costs from "../../services/costService";
import * as ai from "../../services/intelligenceService";

export default function CostExplanation({
  policyId,
  calculationId,
  onExplained,
}: {
  policyId: string;
  calculationId: string;
  onExplained?: () => void;
}) {
  const consent = useResource(
    ai.getAiConsent,
    "No pudimos consultar su autorización de IA.",
  );
  const action = useAction();
  const [result, setResult] = useState<costs.CostExplanationReply | null>(null);

  if (consent.error) return <p className="cost-fine">{consent.error}</p>;
  if (!consent.data) return null;
  if (!consent.data.available || !consent.data.granted)
    return (
      <p className="cost-fine">
        Sin autorización de IA se muestra solo el cálculo.{" "}
        <Link to="/asegurado/privacidad">Autorizar en Privacidad</Link>
      </p>
    );

  return (
    <div aria-live="polite">
      {!result && (
        <button
          type="button"
          className="cost-submit"
          disabled={action.busy}
          onClick={() =>
            void action.run(
              (token) => costs.explainCost(token, policyId, calculationId),
              "No pudimos explicar el resultado. El cálculo no cambia.",
              (value: costs.CostExplanationReply) => {
                setResult(value);
                onExplained?.();
              },
            )
          }
        >
          {action.busy ? "Explicando…" : "Explicar en lenguaje sencillo (IA)"}
        </button>
      )}
      {action.error && <p role="alert">{action.error}</p>}
      {result && (
        <section aria-label="Explicación del resultado">
          <h3>En lenguaje sencillo</h3>
          {result.mode === "simulated" && (
            <p className="cost-fine">
              <strong>Resultado simulado</strong>: no lo redactó un modelo de IA
              real.
            </p>
          )}
          {result.status === "answered" ? (
            <>
              {result.explanation.map((text) => (
                <p key={text}>{text}</p>
              ))}
              <ul className="cost-fine">
                {result.citations.map((cite) => (
                  <li key={`${cite.pageNumber}-${cite.quote}`}>
                    Su póliza, página {cite.pageNumber}: «{cite.quote}»
                  </li>
                ))}
              </ul>
              <p className="cost-fine">{result.disclaimer}</p>
            </>
          ) : (
            <p>
              La explicación se descartó porque no superó la verificación. El
              cálculo no cambia.
            </p>
          )}
        </section>
      )}
    </div>
  );
}
