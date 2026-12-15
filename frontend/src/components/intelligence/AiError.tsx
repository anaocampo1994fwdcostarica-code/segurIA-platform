import { Alert } from "../design-system";
import { AI_ERROR_MESSAGES } from "../../services/aiErrors";

/** Error de una consulta de IA en pantallas que no tienen la compuerta de autorización. */
export default function AiError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Alert tone="error">
      {message}
      {message === AI_ERROR_MESSAGES.AI_CONSENT_REQUIRED &&
        " Puede autorizarlo en el Centro de Privacidad."}
    </Alert>
  );
}
