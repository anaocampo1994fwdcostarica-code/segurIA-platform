// Estado inicial: saludo personalizado y sugerencias que se envían como una consulta real.
import { useId } from "react";
import {
  SUGGESTIONS,
  SUGGESTION_PROMPTS,
  greetingFor,
} from "./assistantLabels";
import Icon from "../private/Icon";

const FLOATING_SUGGESTIONS = [
  { label: "¿Qué cubre mi seguro?", icon: "copilot" },
  { label: "¿Cuánto pagaría por una consulta?", icon: "calculator" },
  { label: "¿Qué documentos necesito?", icon: "document" },
  { label: "¿Cómo solicito un reembolso?", icon: "policy" },
] as const;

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
  floating = false,
}: {
  fullName?: string | null;
  disabled: boolean;
  onPick: (question: string) => void;
  floating?: boolean;
}) {
  const titleId = useId();
  if (floating)
    return (
      <section
        className="assistant-welcome assistant-welcome--floating"
        aria-labelledby={titleId}
      >
        <div className="floating-chat__welcome">
          <span className="floating-chat__welcome-icon" aria-hidden="true">
            <Icon name="copilot" />
          </span>
          <div>
            <h2 id={titleId}>{greetingFor(fullName)}</h2>
            <p>
              Estoy aquí para ayudarle a comprender su seguro, coberturas,
              costos y trámites.
            </p>
          </div>
        </div>
        <h3>Puede preguntarme, por ejemplo:</h3>
        <ul className="assistant-suggestions" aria-label="Preguntas sugeridas">
          {FLOATING_SUGGESTIONS.map(({ label, icon }) => (
            <li key={label}>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onPick(label)}
              >
                <Icon name={icon} />
                <span>{label}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    );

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
