// PolicyReader: explicación opcional en lenguaje sencillo de la lectura ya hecha. La pide la
// persona y requiere autorización de IA; sin ella no se muestra el botón.
import { useState } from "react";
import { useAction } from "../../hooks/useAction";
import { useResource } from "../../hooks/useResource";
import * as ai from "../../services/intelligenceService";
import { Button } from "../design-system";

const TOPICS = {
  covers: "Qué cubre",
  you_pay: "Cuánto paga usted",
  available: "Topes",
  how_to_use: "Cómo usarla",
} as const;

export default function PolicyExplanation({
  policyId,
  versionId,
  onExplained,
}: {
  policyId: string;
  versionId: string;
  onExplained?: () => void;
}) {
  const consent = useResource(
    ai.getAiConsent,
    "No pudimos consultar su autorización de IA.",
  );
  const action = useAction();
  const [result, setResult] = useState<ai.PolicyExplanationReply | null>(null);

  if (!consent.data?.available || !consent.data.granted) return null;

  return (
    <div aria-live="polite">
      {!result && (
        <Button
          type="button"
          variant="secondary"
          loading={action.busy}
          onClick={() =>
            void action.run(
              (token) => ai.explainPolicy(token, { policyId, versionId }),
              "No pudimos explicar su póliza. La lectura no cambia.",
              (value: ai.PolicyExplanationReply) => {
                setResult(value);
                onExplained?.();
              },
            )
          }
        >
          Explicar mi póliza en lenguaje sencillo (IA)
        </Button>
      )}
      {action.error && <p role="alert">{action.error}</p>}
      {result && (
        <section aria-label="Explicación de su póliza">
          <h3>En lenguaje sencillo</h3>
          {result.mode === "simulated" && (
            <p>
              <strong>Resultado simulado</strong>: no lo redactó un modelo de IA
              real.
            </p>
          )}
          {result.status === "answered" ? (
            <>
              {Object.entries(TOPICS).map(([topic, title]) => {
                const points = result.points.filter((p) => p.topic === topic);
                if (!points.length) return null;
                return (
                  <div key={topic}>
                    <h4>{title}</h4>
                    <ul>
                      {points.map((point) => (
                        <li key={point.statement}>
                          {point.statement} (página {point.pages.join(", ")})
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
              <ul>
                {result.points
                  .filter((point) => !point.topic)
                  .map((point) => (
                    <li key={point.statement}>
                      {point.statement} (página {point.pages.join(", ")})
                    </li>
                  ))}
              </ul>
              <p>{result.disclaimer}</p>
            </>
          ) : (
            <p>
              La explicación se descartó porque no superó la verificación. La
              lectura no cambia.
            </p>
          )}
        </section>
      )}
    </div>
  );
}
