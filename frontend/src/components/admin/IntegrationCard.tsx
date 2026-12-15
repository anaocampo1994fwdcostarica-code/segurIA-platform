import type { IntegrationStatus } from "../../services/platformService";
import { Badge } from "../design-system";
import { formatRunDate } from "./automationLabels";
import {
  modeLabels,
  operationLabel,
  outcomeLabels,
  serviceLabels,
  stateLabels,
} from "./integrationLabels";

const yesNo = (value: boolean) => (value ? "Sí" : "No");

export default function IntegrationCard({ item }: { item: IntegrationStatus }) {
  const state = stateLabels[item.state] ?? stateLabels.unknown;
  const { lastIssue, last30Days } = item;
  return (
    <li className="automation-run">
      <div className="phase-heading-row">
        <h3>{serviceLabels[item.service] ?? item.service}</h3>
        <Badge tone={state.tone}>{state.label}</Badge>
      </div>
      <dl>
        <div>
          <dt>Configurada</dt>
          <dd>{yesNo(item.configured)}</dd>
        </div>
        <div>
          <dt>Modo</dt>
          <dd>{modeLabels[item.mode] ?? item.mode}</dd>
        </div>
        <div>
          <dt>Credencial presente</dt>
          <dd>{yesNo(item.credentialPresent)}</dd>
        </div>
        {item.deliveryWebhookEnabled !== undefined && (
          <div>
            <dt>Confirmación de entrega (webhook)</dt>
            <dd>
              {item.deliveryWebhookEnabled ? "Habilitada" : "No habilitada"}
            </dd>
          </div>
        )}
        <div>
          <dt>Último éxito (Costa Rica)</dt>
          <dd>
            {item.lastSuccessAt ? (
              <time dateTime={item.lastSuccessAt}>
                {formatRunDate(item.lastSuccessAt)}
              </time>
            ) : (
              "Sin registros"
            )}
          </dd>
        </div>
        <div className="automation-run__wide">
          <dt>Último fallo o bloqueo</dt>
          <dd>
            {lastIssue ? (
              <>
                {outcomeLabels[lastIssue.outcome]?.label ?? lastIssue.outcome} ·{" "}
                {operationLabel(lastIssue.operation)} · código{" "}
                <code>{lastIssue.errorCode}</code> · modo{" "}
                {modeLabels[lastIssue.mode] ?? lastIssue.mode} ·{" "}
                <time dateTime={lastIssue.at}>
                  {formatRunDate(lastIssue.at)}
                </time>
              </>
            ) : (
              "Sin registros"
            )}
          </dd>
        </div>
        <div className="automation-run__wide">
          <dt>Últimos 30 días</dt>
          <dd>
            {last30Days
              ? `Éxitos: ${last30Days.success} · Fallos: ${last30Days.failure} · Bloqueados: ${last30Days.blocked}`
              : "No disponible"}
          </dd>
        </div>
      </dl>
    </li>
  );
}
