// Resultado de la ejecución de un agente, dentro de su tarjeta.
import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import type * as ai from "../../services/intelligenceService";
import type { InsightView } from "../../types/insights";
import Citations from "../intelligence/Citations";
import PolicyExplanation from "../intelligence/PolicyExplanation";
import PointsList from "../insights/PointsList";
import { formatDateTime } from "../../utils/format";
import { statusLabel, type AgentInfo } from "./catalog";

export interface AgentRun {
  status: string;
  createdAt: string | null;
  mode: string;
  data: unknown;
}

function InsightResult({ view }: { view: InsightView<unknown> }) {
  const status =
    (
      {
        ready: "Listo",
        queued: "En espera",
        not_started: "Aún no iniciado",
        waiting_user: "Requiere una acción",
        unavailable: "No disponible",
        failed: "No se pudo completar",
      } as Record<string, string>
    )[view.status] ?? view.status;
  if (!view.data)
    return (
      <p role="status">
        Estado: {status}
        {view.reason === "NO_DATA"
          ? " · Aún no hay datos registrados"
          : view.reason === "NO_REQUIREMENTS"
            ? " · No hay requisitos confirmados"
            : ""}
      </p>
    );
  const data = view.data as {
    points?: Array<{
      statement: string;
      citations: Parameters<typeof Citations>[0]["citations"];
    }>;
    notFound?: string[];
    disclaimer?: string;
    items?: Array<{
      label: string;
      status: string;
      citations: Parameters<typeof Citations>[0]["citations"];
    }>;
    missingCount?: number;
    summary?: string | null;
    observations?: Array<{ statement: string }>;
    nextSteps?: Array<{ text: string }>;
  };
  return (
    <div>
      {data.points && <PointsList points={data.points} label="Resultado" />}
      {data.items && (
        <>
          <p>
            {data.missingCount
              ? `Faltan ${data.missingCount} documentos o requisitos.`
              : "No se identifican faltantes en los requisitos revisados."}
          </p>
          <ul>
            {data.items.map((item, i) => (
              <li key={`${item.label}-${i}`}>
                {item.label}:{" "}
                {item.status === "missing"
                  ? "Falta"
                  : item.status === "present"
                    ? "Entregado"
                    : "Sin confirmar"}
                <Citations citations={item.citations} />
              </li>
            ))}
          </ul>
        </>
      )}
      {data.nextSteps && (
        <ol>
          {data.nextSteps.map((item, i) => (
            <li key={i}>{item.text}</li>
          ))}
        </ol>
      )}
      {data.summary && <p>{data.summary}</p>}
      {data.observations && (
        <ul>
          {data.observations.map((item, i) => (
            <li key={i}>{item.statement}</li>
          ))}
        </ul>
      )}
      {data.notFound?.map((item) => (
        <p key={item}>No encontrado en el documento: {item}</p>
      ))}
      {data.disclaimer && <p>{data.disclaimer}</p>}
    </div>
  );
}

export default function AgentResult({
  agent,
  result,
  policyId,
  versionId,
  onExplained,
}: {
  agent: AgentInfo;
  result: AgentRun;
  policyId: string;
  versionId: string;
  onExplained: () => void;
}) {
  const target = { policyId, versionId };
  const ref = useRef<HTMLDivElement>(null);
  // Solo desplaza la pantalla hasta el resultado; no consulta nada.
  useEffect(() => {
    ref.current?.scrollIntoView?.({ block: "nearest" });
  }, []);
  return (
    <div ref={ref} className="agent-result" aria-live="polite">
      <h2>Resultado: {agent.title}</h2>
      <small className="agent-technical-name">Agente: {agent.name}</small>
      <p>
        Estado: {statusLabel(result.status)}
        {result.createdAt
          ? ` · Fecha: ${formatDateTime(result.createdAt)}`
          : " · Fecha no disponible"}
        {result.mode === "simulated"
          ? " · Resultado simulado"
          : result.mode === "none"
            ? " · Cálculo sin modelo"
            : ""}
      </p>
      {agent.id === "policy_reader" && (
        <>
          <PolicyExplanation
            key={versionId}
            policyId={policyId}
            versionId={versionId}
            onExplained={onExplained}
          />
          {(result.data as ai.Analysis).summary.map((item, i) => (
            <p key={i}>
              {item.statement} · Páginas{" "}
              {(item.pages ?? []).join(", ") || "No consta"}
            </p>
          ))}
          {(result.data as ai.Analysis).clauses.some(
            (clause) => clause.quoteVerified,
          ) ? (
            <ul aria-label="Citas verificadas">
              {(result.data as ai.Analysis).clauses
                .filter((clause) => clause.quoteVerified)
                .map((clause) => (
                  <li key={clause.id}>
                    {clause.title}: {clause.quote} · Página {clause.pageNumber}
                    {clause.sectionRef ? ` · ${clause.sectionRef}` : ""}
                  </li>
                ))}
            </ul>
          ) : (
            <p>No se encontró una cita verificable para mostrar.</p>
          )}
          {(result.data as ai.Analysis).status === "succeeded" && (
            <Link to={`/asegurado/polizas/${policyId}/analisis`}>
              Ver análisis completo
            </Link>
          )}
        </>
      )}
      {agent.id === "coverage_ai" || agent.id === "exclusion_ai" ? (
        <>
          <p>
            {(result.data as ai.Answer).status === "insufficient_info"
              ? "No hay información suficiente en las cláusulas confirmadas; el agente se abstuvo."
              : ""}
          </p>
          <PointsList
            points={(result.data as ai.Answer).result.points}
            target={target}
            label="Respuesta"
          />
          {(result.data as ai.Answer).result.notFound.map((item) => (
            <p key={item}>No encontrado en el documento: {item}</p>
          ))}
        </>
      ) : null}
      {agent.id === "document_check" ||
      agent.id === "claim_assistant" ||
      agent.id === "financial_insights" ? (
        <InsightResult view={result.data as InsightView<unknown>} />
      ) : null}
    </div>
  );
}
