import type { AuditLogEntry } from "../../services/platformService";
import { ROLE_LABELS } from "../../auth/roleHome";
import type { UserRole } from "../../types/auth";
import { Badge } from "../design-system";
import { actionLabels, outcomeLabels } from "./auditLabels";
import { formatRunDate } from "./automationLabels";

function Field({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="automation-run__wide">
      <dt>{label}</dt>
      <dd>{value ? <code>{value}</code> : "Sin identificador"}</dd>
    </div>
  );
}

export default function AuditLogItem({ entry }: { entry: AuditLogEntry }) {
  // Un valor desconocido se muestra tal cual en vez de romper el panel.
  const outcome = outcomeLabels[entry.outcome] ?? {
    label: entry.outcome,
    tone: "info" as const,
  };
  return (
    <li className="automation-run">
      <div className="phase-heading-row">
        <h4>{actionLabels[entry.action] ?? entry.action}</h4>
        <Badge tone={outcome.tone}>{outcome.label}</Badge>
      </div>
      <dl>
        <div>
          <dt>Fecha (Costa Rica)</dt>
          <dd>
            <time dateTime={entry.occurredAt}>
              {formatRunDate(entry.occurredAt)}
            </time>
          </dd>
        </div>
        <div>
          <dt>Rol del actor</dt>
          <dd>
            {entry.actorRole
              ? (ROLE_LABELS[entry.actorRole as UserRole] ?? entry.actorRole)
              : "No registrado"}
          </dd>
        </div>
        <Field label="Actor" value={entry.actorUserId} />
        <div className="automation-run__wide">
          <dt>Recurso</dt>
          <dd>
            {entry.resourceType ?? "Sin recurso"}{" "}
            {entry.resourceId && <code>{entry.resourceId}</code>}
          </dd>
        </div>
        {entry.organizationId && (
          <Field label="Organización" value={entry.organizationId} />
        )}
        {entry.detailCode && (
          <Field label="Código de detalle" value={entry.detailCode} />
        )}
        <Field label="Correlación" value={entry.correlationId} />
      </dl>
    </li>
  );
}
