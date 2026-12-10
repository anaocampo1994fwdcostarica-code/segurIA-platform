import type { ReactNode } from "react";
import type {
  AiEngineAgent,
  AiEngineOverview,
} from "../../services/platformService";
import { Badge } from "../design-system";
import {
  NO_DATA,
  agentInfo,
  operationalState,
  count,
  kindLabels,
  ms,
  stopReasonLabels,
  successPercent,
  usd,
} from "./aiEngineLabels";

function Entry({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div>
      <dt>{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Breakdown({
  rows,
  labels = {},
}: {
  rows: Array<[string, number]>;
  labels?: Record<string, string>;
}) {
  if (!rows.length) return <>{NO_DATA}</>;
  return (
    <ul>
      {rows.map(([key, value]) => (
        <li key={key}>
          {labels[key] ?? key}: {count(value)}
        </li>
      ))}
    </ul>
  );
}

export default function AiEngineAgentCard({
  agent,
  overview,
}: {
  agent: AiEngineAgent;
  overview: AiEngineOverview;
}) {
  const info = agentInfo[agent.agent];
  const state = operationalState(agent, overview.provider);
  const titleId = `ai-agent-${agent.agent}`;
  const { origin, tokens } = agent;
  const hasRuns = agent.runs > 0;
  return (
    <li className="automation-run" aria-labelledby={titleId}>
      <div className="phase-heading-row">
        <h4 id={titleId}>{info?.name ?? agent.label}</h4>
        <Badge tone={state.tone}>{state.label}</Badge>
      </div>
      <p className="phase-muted">
        {info?.duty ?? "Responsabilidad no catalogada."}
      </p>
      <p className="phase-muted">
        {kindLabels[agent.kind] ?? agent.kind} · {agent.label}
      </p>
      <dl>
        <Entry term="Ejecuciones">{count(agent.runs)}</Entry>
        <Entry term="Exitosas / fallidas">
          {count(agent.succeeded)} / {count(agent.failed)} (
          {successPercent(agent.succeeded, agent.runs)})
        </Entry>
        <Entry term="Origen">
          {hasRuns
            ? `Real: ${count(origin.live)} · Simulado: ${count(origin.simulated)}`
            : NO_DATA}
        </Entry>
        <Entry term="Duración p50 / p95">
          {ms(agent.durationMs.p50)} / {ms(agent.durationMs.p95)}
        </Entry>
        <Entry term="Tokens (entrada / salida)">
          {hasRuns
            ? `${count(tokens.input)} / ${count(tokens.output)}`
            : NO_DATA}
        </Entry>
        <Entry term="Costo">{hasRuns ? usd(agent.costUsd) : NO_DATA}</Entry>
        <Entry term="Presupuesto disponible (esta base)">
          {usd(overview.budget.remainingUsd)}
        </Entry>
        <Entry term="Motivos de cierre">
          <Breakdown
            rows={Object.entries(agent.stopReasons)}
            labels={stopReasonLabels}
          />
        </Entry>
        <Entry term="Errores (códigos)">
          {agent.errorCodes.length ? (
            <ul>
              {agent.errorCodes.map((item) => (
                <li key={item.code}>
                  <code>{item.code}</code>: {count(item.count)}
                </li>
              ))}
            </ul>
          ) : (
            NO_DATA
          )}
        </Entry>
        <Entry term="Herramientas utilizadas">
          {agent.tools.length ? (
            <ul>
              {agent.tools.map((tool) => (
                <li key={tool.tool}>
                  <code>{tool.tool}</code>: {count(tool.calls)} llamadas,{" "}
                  {count(tool.failed)} fallidas
                </li>
              ))}
            </ul>
          ) : (
            NO_DATA
          )}
        </Entry>
      </dl>
    </li>
  );
}
