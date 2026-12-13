// Estado inicial: saludo personalizado y sugerencias que se envían como una consulta real.
import { useId } from "react";
import {
  SUGGESTIONS,
  SUGGESTION_PROMPTS,
  greetingFor,
} from "./assistantLabels";

const descriptions = [
  "Consulta los servicios, límites y condiciones de tu póliza.",
  "Revisa las situaciones y servicios excluidos.",
  "Conoce los pasos para solicitar un reembolso.",
  "Consulta los documentos necesarios para tu trámite.",
];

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
      <h2 id={titleId}>{greetingFor(fullName)}</h2>
      <p>Elige una opción o escribe tu pregunta.</p>
      <ul className="assistant-suggestions" aria-label="Preguntas sugeridas">
        {SUGGESTIONS.map((question, index) => (
          <li key={question}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onPick(SUGGESTION_PROMPTS[index] ?? question)}
            >
              {question}
              <small>{descriptions[index]}</small>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
