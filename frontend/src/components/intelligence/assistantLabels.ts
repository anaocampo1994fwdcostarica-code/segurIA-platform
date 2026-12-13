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
  "Consultar mis coberturas",
  "¿Qué no cubre mi seguro?",
  "Consultar una atención médica",
  "Ayuda con un reembolso",
  "Requisitos y documentos",
  "Orientación sobre mi seguro",
] as const;

/** Solo el nombre de pila; sin nombre, el saludo es genérico. */
export function greetingFor(fullName: string | undefined | null): string {
  const first = fullName?.trim().split(/\s+/)[0];
  return first
    ? `¡Hola, ${first}! Estoy aquí para ayudarte a comprender tu seguro y aprovechar tus beneficios. ¿En qué puedo ayudarte hoy?`
    : "¡Hola! Estoy aquí para ayudarte a comprender tu seguro y aprovechar tus beneficios. ¿En qué puedo ayudarte hoy?";
}
