// Respuesta fundamentada: separa lo hallado en la póliza, lo no hallado y lo que debe
// confirmar la aseguradora.
import { Alert } from "../design-system";
import type { Answer, Target } from "../../services/intelligenceService";
import CitedList from "./CitedList";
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
  const { points, notFound, needsConfirmation } = answer.result;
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
      {answer.status === "insufficient_info" && (
        <Alert tone="info">
          No hay información suficiente para responder con respaldo en su
          póliza.
        </Alert>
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
      <p className="ds-note">{answer.disclaimer}</p>
    </div>
  );
}
