import type {
  AutomationRun,
  AutomationRunStatus,
  AutomationWorkflow,
  EmailDelivery,
  EmailMode,
} from "../../services/platformService";

export const workflowLabels: Record<AutomationWorkflow, string> = {
  "policy-processing": "Procesamiento de pólizas",
  "claim-deadlines": "Plazos de reclamos",
  "policy-renewals": "Renovaciones de pólizas",
};

export const runStatus: Record<
  AutomationRunStatus,
  { label: string; tone: "info" | "success" | "error" }
> = {
  running: { label: "En curso", tone: "info" },
  succeeded: { label: "Exitosa", tone: "success" },
  failed: { label: "Fallida", tone: "error" },
};

export const emailModeLabels: Record<EmailMode, string> = {
  disabled: "Deshabilitado: no se envía ningún correo",
  simulated: "Simulado: no sale ningún correo real",
  resend: "Envío real mediante Resend",
};

/** El contador `sent` de una ejecución nunca significa «entregado». */
export const sentLabels: Record<EmailMode, string> = {
  disabled: "procesados",
  simulated: "simulados",
  resend: "aceptados por el proveedor",
};

export const deliveryLabels: Array<[keyof EmailDelivery, string, string]> = [
  ["pending", "Pendiente", "Todavía sin resultado de envío."],
  [
    "accepted",
    "Aceptado por el proveedor",
    "Recibido para envío; la entrega no está confirmada.",
  ],
  ["delivered", "Entregado", "El proveedor confirmó la entrega."],
  ["failed", "Fallido", "No se pudo enviar o entregar."],
  ["simulated", "Simulado", "Prueba: no salió ningún correo real."],
  [
    "disabled",
    "Deshabilitado",
    "No se intentó o se descartó el envío por configuración o preferencias.",
  ],
];

const n8nLabels: Record<string, string> = {
  not_configured: "Sin configurar",
  configured_without_runs: "Configurada, sin ejecuciones registradas",
  last_run_succeeded: "Última ejecución exitosa",
  last_run_failed: "Última ejecución fallida",
};
export const describeN8n = (value: string) => n8nLabels[value] ?? value;

const dateFormat = new Intl.DateTimeFormat("es-CR", {
  timeZone: "America/Costa_Rica",
  dateStyle: "medium",
  timeStyle: "medium",
});
export const formatRunDate = (value: string) =>
  dateFormat.format(new Date(value));

export function formatDuration({ durationMs, status }: AutomationRun) {
  if (durationMs === null)
    return status === "running" ? "En curso" : "No disponible";
  if (durationMs < 1000) return `${durationMs} ms`;
  if (durationMs < 59_950) return `${(durationMs / 1000).toFixed(1)} s`;
  const seconds = Math.round(durationMs / 1000);
  return `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}
