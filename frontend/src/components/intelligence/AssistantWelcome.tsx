// Estado inicial: saludo personalizado y sugerencias que se envían como una consulta real.
import { useId } from "react";
import AssistantAvatar from "./AssistantAvatar";
import { SUGGESTIONS, greetingFor } from "./assistantLabels";

export default function AssistantWelcome({
  fullName,
  disabled,
  onPick,
}: {
  fullName?: string | null;
  disabled: boolean;
  onPick: (question: string) => void;
}) {
  const titleId = useId();
  return (
    <section className="assistant-welcome" aria-labelledby={titleId}>
      <AssistantAvatar large />
      <h2 id={titleId}>{greetingFor(fullName)}</h2>
      <p>Elija una pregunta frecuente o escriba la suya.</p>
      <ul className="assistant-suggestions" aria-label="Preguntas sugeridas">
        {SUGGESTIONS.map((question) => (
          <li key={question}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onPick(question)}
            >
              {question}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
