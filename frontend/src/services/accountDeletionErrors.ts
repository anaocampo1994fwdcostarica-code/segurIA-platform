// Mensajes propios de la baja de la cuenta (nunca el texto del servidor).
import { ApiError } from "./api";
import { describeApiError, errorCategory } from "./apiErrors";

const MESSAGES: Readonly<Record<string, string>> = {
  REAUTHENTICATION_FAILED:
    "La contraseña no es correcta. Su cuenta no se eliminó.",
  CSRF_INVALID:
    "No pudimos validar la solicitud. Vuelva a enviarla para intentarlo de nuevo.",
  LAST_PLATFORM_ADMIN:
    "Es la única cuenta administradora de la plataforma. Debe existir otra antes de eliminar esta.",
};

export function describeDeletionError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code && Object.hasOwn(MESSAGES, error.code))
      return MESSAGES[error.code]!;
    // Resultado incierto: pudo haberse registrado. No se repite automáticamente.
    if (["timeout", "network", "invalid_response"].includes(error.kind))
      return "No pudimos confirmar el resultado: es posible que la solicitud se haya registrado. Recargue la página antes de intentarlo de nuevo.";
  }
  const category = errorCategory(error);
  if (category === "validation")
    return "Revise la contraseña y la frase de confirmación.";
  if (category === "unauthorized")
    return "No pudimos confirmar su sesión. Vuelva a enviar la solicitud.";
  return describeApiError(
    error,
    "No pudimos eliminar su cuenta. Intente nuevamente.",
  );
}
