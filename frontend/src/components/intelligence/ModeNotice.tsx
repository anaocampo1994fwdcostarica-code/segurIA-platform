import { Alert } from "../design-system";
import type { AiMode, ReplyMode } from "../../services/intelligenceService";

/** Aviso permanente (no descartable) sobre el origen de lo que se muestra. */
export default function ModeNotice({
  mode,
}: {
  mode: AiMode | ReplyMode | null | undefined;
}) {
  if (mode === "simulated")
    return (
      <Alert tone="warning">
        Modo simulado: no se consultó ningún modelo de IA
      </Alert>
    );
  if (mode === "disabled")
    return (
      <Alert tone="warning" title="IA deshabilitada">
        La IA está deshabilitada en este entorno: no se pueden hacer análisis ni
        consultas nuevas. Su información guardada sigue disponible.
      </Alert>
    );
  if (mode === "none")
    return (
      <p className="ds-note">
        Para esta respuesta no se consultó ningún modelo de IA.
      </p>
    );
  return null;
}
