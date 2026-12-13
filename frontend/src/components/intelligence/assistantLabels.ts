import type { ChatReply } from "../../services/intelligenceService";

export const ASSISTANT_NAME = "Asistente SegurIA";

/** Etiqueta discreta del origen de una respuesta, sin atribuir cálculos al modelo. */
export function originLabel(reply: ChatReply): string {
  if (reply.kind) return "Respuesta local de SegurIA, sin consultar IA";
  // Las cifras de un cálculo son de SegurIA: el modelo solo redacta la explicación.
  const subject = reply.calculation ? "Explicación" : "Respuesta";
  if (reply.mode === "live")
    return reply.calculation
      ? "Explicación generada con IA"
      : "Generada con IA";
  if (reply.mode === "simulated")
    return `${subject} simulada, sin modelo de IA`;
  return "Respuesta de SegurIA, sin consultar un modelo de IA";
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
  return first
    ? `¡Hola, ${first}! Estoy aquí para ayudarte a comprender tu seguro y aprovechar tus beneficios. ¿En qué puedo ayudarte hoy?`
    : "¡Hola! Estoy aquí para ayudarte a comprender tu seguro y aprovechar tus beneficios. ¿En qué puedo ayudarte hoy?";
}
