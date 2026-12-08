import type { AutomationRun } from "../../services/platformService";
import { Badge } from "../design-system";
import {
  emailModeLabels,
  formatDuration,
  formatRunDate,
  runStatus,
  sentLabels,
  workflowLabels,
} from "./automationLabels";

function TechnicalResult({ run }: { run: AutomationRun }) {
  const { result, status, errorCode } = run;
  if (result)
    return (
      <>
        <span>
          Seleccionados: {result.selected} · Avisos creados: {result.created} ·
          Duplicados: {result.duplicates}
        </span>
        <span>
          Correos {sentLabels[result.emailMode]}: {result.emails.sent} ·
          fallidos: {result.emails.failed} · omitidos: {result.emails.skipped}
        </span>
        <span>{emailModeLabels[result.emailMode]}</span>
      </>
    );
  if (errorCode)
    return (
      <span>
        Código de error: <code>{errorCode}</code>
      </span>
    );
  return (
    <span>
      {status === "running" ? "Aún sin resultado" : "Sin resultado registrado"}
    </span>
  );
}

export default function AutomationRunItem({ run }: { run: AutomationRun }) {
  // Un valor desconocido se muestra tal cual en vez de romper el panel.
  const state = runStatus[run.status] ?? { label: run.status, tone: "info" };
  return (
    <li className="automation-run">
      <div className="phase-heading-row">
        <h4>{workflowLabels[run.workflow] ?? run.workflow}</h4>
        <Badge tone={state.tone}>{state.label}</Badge>
      </div>
      <dl>
        <div>
          <dt>Inicio (Costa Rica)</dt>
          <dd>
            <time dateTime={run.startedAt}>{formatRunDate(run.startedAt)}</time>
          </dd>
        </div>
        <div>
          <dt>Duración</dt>
          <dd>{formatDuration(run)}</dd>
        </div>
        <div className="automation-run__wide">
          <dt>Resultado técnico</dt>
          <dd className="automation-run__result">
            <TechnicalResult run={run} />
          </dd>
        </div>
        <div className="automation-run__wide">
          <dt>Correlación</dt>
          <dd>
            {run.correlationId ? (
              <code>{run.correlationId}</code>
            ) : (
              "Sin identificador"
            )}
          </dd>
        </div>
      </dl>
    </li>
  );
}
