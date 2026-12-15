// Estado inicial: saludo personalizado y sugerencias que se envían como una consulta real.
import { useId } from "react";
import {
  SUGGESTIONS,
  SUGGESTION_PROMPTS,
  greetingFor,
} from "./assistantLabels";

const descriptions = [
  "Conozca qué servicios cubre su seguro, porcentajes, límites y condiciones.",
  "Descubra qué situaciones, tratamientos o servicios no están cubiertos.",
  "Conozca los pasos y requisitos para realizar un reembolso.",
  "Consulte qué documentos necesita presentar para cada trámite.",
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
      <p>
        Estoy aquí para ayudarte a comprender tu seguro y aprovechar tus
        beneficios. ¿En qué puedo ayudarte hoy?
      </p>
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
