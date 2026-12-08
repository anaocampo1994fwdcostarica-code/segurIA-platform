import { Alert } from "../design-system";
import type {
  AiMode,
  ReplyMode,
  ReplyStatus,
} from "../../services/intelligenceService";

/**
 * Aviso permanente (no descartable) sobre el origen de lo que se muestra:
 * DeepSeek real, modo simulado, agente determinista o proveedor no disponible.
 * `calculation`: el resultado lo calcula el código y el modelo solo lo explica.
 */
export default function ModeNotice({
  mode,
  model,
  status,
  notice,
  calculation = false,
  budgetAvailable = true,
}: {
  mode: AiMode | ReplyMode | null | undefined;
  model?: string | null;
  status?: ReplyStatus;
  notice?: string;
  calculation?: boolean;
  budgetAvailable?: boolean;
}) {
  // Un fallo del proveedor manda sobre el modo: no hay texto de IA que atribuir.
  if (status === "provider_error")
    return (
      <Alert tone="warning" title="Proveedor no disponible">
        {notice ?? "No se pudo generar la explicación."}
        {calculation &&
          " Los datos mostrados están completos: los calculó SegurIA."}
      </Alert>
    );
  if (mode === "live" && !budgetAvailable)
    return (
      <Alert tone="warning" title="Proveedor no disponible">
        Se agotó el presupuesto de IA configurado: no se consultará a DeepSeek.
        Los cálculos y su información guardada siguen disponibles.
      </Alert>
    );
  if (mode === "live")
    return (
      <Alert tone="info" title="DeepSeek real">
        {model ? `Modelo ${model}. ` : ""}
        {calculation &&
          "Las cifras y listas las calcula SegurIA; el modelo solo redacta la explicación. "}
        Es orientación: verifíquela con las citas y sus documentos antes de
        decidir.
      </Alert>
    );
  if (mode === "simulated")
    return (
      <>
        <Alert tone="warning">
          Modo simulado: no se consultó ningún modelo de IA
        </Alert>
        {calculation && (
          <p className="ds-note">
            Las cifras y listas las calcula SegurIA; la explicación es simulada.
          </p>
        )}
      </>
    );
  if (mode === "disabled")
    return (
      <Alert tone="warning" title="Proveedor no disponible">
        La IA está deshabilitada en este entorno: no se pueden hacer análisis ni
        consultas nuevas. Su información guardada sigue disponible.
      </Alert>
    );
  if (mode === "none")
    return (
      <p className="ds-note">
        {calculation
          ? "Agente determinista: calculado por SegurIA, sin consultar un modelo de IA."
          : "Para esta respuesta no se consultó ningún modelo de IA."}
      </p>
    );
  return null;
}
