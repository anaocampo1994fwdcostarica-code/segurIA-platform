import type { ChatReply } from "../../services/intelligenceService";

export const ASSISTANT_NAME = "Asistente SegurIA";

/** Etiqueta discreta del origen de una respuesta, sin atribuir cálculos al modelo. */
export function originLabel(reply: ChatReply): string {
  if (reply.kind) return "Respuesta local de SegurIA, sin consultar IA";
  if (reply.mode === "live")
    return reply.calculation
      ? "Explicación generada con IA"
      : "Generada con IA";
  // «none» y «simulated»: no intervino un modelo; la respuesta sale de lo guardado.
  return "Respuesta basada en su póliza guardada";
}

export const SUGGESTIONS = [
  "Mis coberturas",
  "Exclusiones de mi seguro",
  "Orientación sobre reembolsos",
  "Requisitos y documentos",
] as const;

export const SUGGESTION_PROMPTS = [
  "¿Qué coberturas tiene mi póliza?",
  "¿Qué exclusiones tiene mi seguro?",
  "¿Cómo sigo mi reembolso y qué pasos debo realizar?",
  "¿Qué requisitos y documentos necesito presentar?",
] as const;

/** Solo el nombre de pila; sin nombre, el saludo es genérico. */
export function greetingFor(fullName: string | undefined | null): string {
  const first = fullName?.trim().split(/\s+/)[0];
  return first ? `¡Hola, ${first}!` : "¡Hola!";
}
