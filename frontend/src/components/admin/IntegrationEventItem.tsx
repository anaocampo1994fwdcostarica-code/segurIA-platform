import type { IntegrationEvent } from "../../services/platformService";
import { Badge } from "../design-system";
import { formatRunDate } from "./automationLabels";
import {
  modeLabels,
  operationLabel,
  outcomeLabels,
  serviceLabels,
} from "./integrationLabels";

export default function IntegrationEventItem({
  event,
}: {
  event: IntegrationEvent;
}) {
  // Un valor desconocido se muestra tal cual en vez de romper el panel.
  const outcome = outcomeLabels[event.outcome] ?? {
    label: event.outcome,
    tone: "info" as const,
  };
  return (
    <li className="automation-run">
      <div className="phase-heading-row">
        <h4>{operationLabel(event.operation)}</h4>
        <Badge tone={outcome.tone}>{outcome.label}</Badge>
      </div>
      <dl>
        <div>
          <dt>Servicio</dt>
          <dd>{serviceLabels[event.service] ?? event.service}</dd>
        </div>
        <div>
          <dt>Modo</dt>
          <dd>{modeLabels[event.mode] ?? event.mode}</dd>
        </div>
        <div>
          <dt>Fecha (Costa Rica)</dt>
          <dd>
            <time dateTime={event.createdAt}>
              {formatRunDate(event.createdAt)}
            </time>
          </dd>
        </div>
        {event.errorCode && (
          <div>
            <dt>Código de error</dt>
            <dd>
              <code>{event.errorCode}</code>
            </dd>
          </div>
        )}
        <div className="automation-run__wide">
          <dt>Correlación</dt>
          <dd>
            <code>{event.correlationId}</code>
          </dd>
        </div>
      </dl>
    </li>
  );
}
