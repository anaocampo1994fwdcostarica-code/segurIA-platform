import { useCallback, useState } from "react";
import { useResource } from "../../hooks/useResource";
import {
  getAiEngineOverview,
  type AiEngineWindow,
} from "../../services/platformService";
import { Card } from "../design-system";
import LoadState from "../intelligence/LoadState";
import SelectField from "../knowledge/SelectField";
import AiEngineAgentCard from "./AiEngineAgentCard";
import {
  NO_DATA,
  count,
  periodOptions,
  providerLabels,
  usd,
} from "./aiEngineLabels";

/** Panel de solo lectura del motor interno de agentes (paquete D, §10 del documento 28). */
export default function AiEngineOverview() {
  const [days, setDays] = useState<AiEngineWindow>(7);
  const load = useCallback(
    (token: string) => getAiEngineOverview(token, days),
    [days],
  );
  const { data, error, reload } = useResource(
    load,
    "No pudimos cargar el motor de inteligencia artificial.",
  );
  const queue = data?.queue;

  return (
    <Card className="automation-runs" aria-labelledby="ai-engine-title">
      <h2 id="ai-engine-title">Motor de inteligencia artificial</h2>
      <p>
        Actividad real de los agentes internos en el periodo elegido. Cuando un
        dato no existe se indica «{NO_DATA}».
      </p>
      <div className="phase-filters">
        <SelectField
          id="ai-engine-period"
          label="Periodo"
          options={periodOptions}
          value={String(days)}
          onChange={(event) =>
            setDays(Number(event.target.value) as AiEngineWindow)
          }
        />
      </div>
      <div aria-live="polite">
        {!data ? (
          <LoadState
            error={error}
            label="Cargando el motor de inteligencia artificial"
            onRetry={() => void reload()}
          />
        ) : (
          <>
            {error && <p role="alert">{error}</p>}
            <dl className="automation-delivery">
              <div>
                <dt>Proveedor configurado</dt>
                <dd>
                  <strong>
                    {providerLabels[data.provider.configured] ??
                      data.provider.configured}
                  </strong>
                  <small>
                    Modo:{" "}
                    {providerLabels[data.provider.mode] ?? data.provider.mode}
                  </small>
                  {data.provider.realExecution && (
                    <small>
                      Consumo real:{" "}
                      {
                        {
                          off: "no autorizado",
                          manual: "solo a solicitud de una persona",
                          automatic: "automático autorizado",
                        }[data.provider.realExecution]
                      }
                    </small>
                  )}
                </dd>
              </div>
              <div>
                <dt>Presupuesto de esta base de datos</dt>
                <dd>
                  <strong>{usd(data.budget.remainingUsd)}</strong>
                  <small>
                    Comprometido {usd(data.budget.committedUsd)} de{" "}
                    {usd(data.budget.limitUsd)}. El tope total entre bases se
                    controla aparte.
                  </small>
                </dd>
              </div>
              <div>
                <dt>Cola de trabajos</dt>
                <dd>
                  <strong>{count(queue?.queued)}</strong>
                  <small>
                    En ejecución: {count(queue?.running)} · Recuperados:{" "}
                    {count(queue?.orphanedRecovered)}
                  </small>
                </dd>
              </div>
            </dl>
            {data.agents.length ? (
              <ol className="automation-list" aria-label="Agentes del motor">
                {data.agents.map((agent) => (
                  <AiEngineAgentCard
                    key={agent.agent}
                    agent={agent}
                    overview={data}
                  />
                ))}
              </ol>
            ) : (
              <p>El motor no devolvió agentes para este periodo.</p>
            )}
            <p className="phase-muted">{data.privacy}</p>
          </>
        )}
      </div>
    </Card>
  );
}
