// Respuesta fundamentada: separa lo hallado en la póliza, lo no hallado y lo que debe
// confirmar la aseguradora.
import { Alert } from "../design-system";
import type { Answer, Target } from "../../services/intelligenceService";
import ActivityLog from "./ActivityLog";
import CitedList from "./CitedList";
import CostBreakdown from "./CostBreakdown";
import ModeNotice from "./ModeNotice";

function Section({
  tone,
  title,
  items,
}: {
  tone: "missing" | "confirm";
  title: string;
  items: string[];
}) {
  if (items.length === 0) return null;
  return (
    <div className={`ai-section ai-section--${tone}`}>
      <h3>{title}</h3>
      <ul>
        {items.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

export default function AnswerResult({
  answer,
  target,
}: {
  answer: Answer;
  target?: Target;
}) {
  const { points, notFound } = answer.result;
  const { clarification, calculation, scenario } = answer;
  // El backend repite la pregunta en "por confirmar": se muestra una sola vez.
  const needsConfirmation = answer.result.needsConfirmation.filter(
    (item) => item !== clarification,
  );
  const fromPolicy = points.filter((point) =>
    point.citations.some((citation) => citation.type === "clause"),
  );
  const general = points.filter((point) => !fromPolicy.includes(point));
  return (
    <div className="ai-stack">
      <ModeNotice mode={answer.mode} status={answer.status} />
      {answer.status === "blocked_by_validator" && (
        <Alert tone="warning">
          La respuesta se descartó porque no superó la validación.
        </Alert>
      )}
      {clarification && (
        <div className="ai-section ai-section--clarify" role="note">
          <h3>Se necesita una aclaración</h3>
          <p>{clarification}</p>
          <p className="ds-note">Incluya ese detalle en su próxima consulta.</p>
        </div>
      )}
      {answer.status === "insufficient_info" && !clarification && (
        <Alert tone="info">
          No hay información suficiente para responder con respaldo en su
          póliza.
        </Alert>
      )}
      {calculation && (
        <div>
          <h3>Estimación de costo</h3>
          <p className="ds-note">
            Estimación calculada por el código de SegurIA, no por el modelo de
            IA.
          </p>
          {scenario && (
            <p>
              Valores usados: gasto {scenario.currency} {scenario.amount},
              deducible {scenario.currency} {scenario.deductible}, copago{" "}
              {scenario.copayPercent} % más {scenario.currency}{" "}
              {scenario.copayFixed}. Verifique que sean los correctos.
            </p>
          )}
          <CostBreakdown calculation={calculation} />
        </div>
      )}
      <CitedList
        title="Encontrado en su póliza"
        tone="found"
        points={fromPolicy}
        target={target}
      />
      <CitedList
        title="Información general (no es parte de su póliza)"
        tone="general"
        points={general}
        target={target}
      />
      <Section tone="missing" title="No encontrado" items={notFound} />
      <Section
        tone="confirm"
        title="Confirme con su aseguradora"
        items={needsConfirmation}
      />
      <ActivityLog
        activity={answer.activity}
        mode={answer.mode}
        status={answer.status}
        stopReason={answer.stopReason}
        citations={points.flatMap((point) => point.citations)}
      />
      <p className="ds-note">{answer.disclaimer}</p>
    </div>
  );
}
