import type {
  IntegrationMode,
  IntegrationOutcome,
  IntegrationService,
  IntegrationState,
} from "../../services/platformService";
import { AGENT_NAMES } from "../intelligence/labels";
import { describeN8n, workflowLabels } from "./automationLabels";

export const serviceLabels: Record<IntegrationService, string> = {
  deepseek: "DeepSeek (inteligencia artificial)",
  resend: "Resend (correo)",
  n8n: "n8n (automatizaciones)",
};
export const stateLabels: Record<
  IntegrationState,
  { label: string; tone: "info" | "success" | "warning" | "error" }
> = {
  disabled: { label: "Deshabilitado", tone: "info" },
  simulated: { label: "Simulado", tone: "warning" },
  operational: {
    label: "Operativo según la última ejecución",
    tone: "success",
  },
  error: { label: "Error", tone: "error" },
  no_evidence: { label: "Sin evidencia de ejecución", tone: "warning" },
  unknown: { label: "Estado desconocido", tone: "warning" },
};
export const modeLabels: Record<IntegrationMode, string> = {
  disabled: "Deshabilitado",
  simulated: "Simulado",
  live: "Real (apunta al proveedor)",
};
export const outcomeLabels: Record<
  IntegrationOutcome,
  { label: string; tone: "success" | "warning" | "error" }
> = {
  success: { label: "Éxito", tone: "success" },
  failure: { label: "Fallo", tone: "error" },
  blocked: { label: "Bloqueado", tone: "warning" },
};

const operationLabels: Record<string, string> = {
  ...AGENT_NAMES,
  ...Object.fromEntries(
    Object.entries(workflowLabels).map(([key, label]) => [
      key.replaceAll("-", "_"),
      label,
    ]),
  ),
  verification: "Verificación de correo",
  password_reset: "Restablecimiento de contraseña",
  account_deletion: "Aviso de eliminación de cuenta",
  delivery_event: "Confirmación de entrega",
};
export const operationLabel = (operation: string) =>
  operationLabels[operation] ?? operation;

/** Resumen de configuración del panel: describe el modo, nunca el funcionamiento. */
const serviceRows: Record<
  string,
  { label: string; values: Record<string, string> }
> = {
  database: {
    label: "Base de datos",
    values: { available: "Disponible", unavailable: "No disponible" },
  },
  email: {
    label: "Modo de correo configurado",
    values: {
      configured: "Resend (envío real)",
      simulated: "Simulado",
      disabled: "Deshabilitado",
    },
  },
  aiProvider: {
    label: "Proveedor de IA configurado",
    values: {
      deepseek: "DeepSeek",
      simulated: "Simulado",
      disabled: "Deshabilitado",
    },
  },
};
export function describeService(key: string, value: string) {
  if (key === "n8n")
    return { label: "Automatización n8n", value: describeN8n(value) };
  const row = serviceRows[key];
  return { label: row?.label ?? key, value: row?.values[value] ?? value };
}
