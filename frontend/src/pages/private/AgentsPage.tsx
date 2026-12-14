import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useAction } from "../../hooks/useAction";
import { usePolicySelection } from "../../hooks/usePolicySelection";
import { useResource } from "../../hooks/useResource";
import * as claims from "../../services/claimsService";
import * as finance from "../../services/financeService";
import * as ai from "../../services/intelligenceService";
import * as insights from "../../services/insightsService";
import type {
  ChatReply,
  Analysis,
  Interaction,
} from "../../services/intelligenceService";
import type {
  ClaimInsights,
  CostEstimateReply,
  FinanceInsights,
} from "../../services/insightsService";
import type { ClaimTracking } from "../../services/claimsService";
import type { InsightView } from "../../types/insights";
import { POLICY_TYPES } from "../../components/intelligence/labels";
import PolicyWorkspaceSelector from "../../components/insurance/PolicyWorkspaceSelector";
import ConsentGate from "../../components/intelligence/ConsentGate";
import Citations from "../../components/intelligence/Citations";
import PointsList from "../../components/insights/PointsList";
import { Alert, Button, Card } from "../../components/design-system";
import { formatDateTime } from "../../utils/format";
import CostBreakdown from "../../components/intelligence/CostBreakdown";

type Result = {
  agent: string;
  status: string;
  createdAt: string | null;
  mode: string;
  data: unknown;
};

const catalog = [
  {
    id: "policy_reader",
    name: "PolicyReader",
    use: "Resume los datos y condiciones que aparecen en su póliza.",
    input: "Póliza y versión propias",
    output: "Resumen con datos y citas por página",
  },
  {
    id: "coverage_ai",
    name: "CoverageAI",
    use: "Consulta coberturas y límites de su póliza.",
    input: "Póliza y versión propias",
    output: "Respuesta con citas o abstención",
  },
  {
    id: "exclusion_ai",
    name: "ExclusionAI",
    use: "Consulta exclusiones y períodos de espera.",
    input: "Póliza y versión propias",
    output: "Respuesta con citas o abstención",
  },
  {
    id: "cost_advisor",
    name: "CostAdvisor",
    use: "Estima un gasto según los datos confirmados de su póliza.",
    input: "Monto, deducible, copago y límites de la póliza",
    output: "Estimación o datos faltantes",
  },
  {
    id: "claim_assistant",
    name: "ClaimAssistant",
    use: "Orienta sobre los siguientes pasos de un trámite propio.",
    input: "Tipo de trámite y póliza asociada",
    output: "Pasos con citas cuando existan",
  },
  {
    id: "document_check",
    name: "DocumentCheck",
    use: "Indica qué documentos faltan para un trámite.",
    input: "Tipo de trámite y documentos entregados",
    output: "Lista de faltantes, sin aprobar el trámite",
  },
  {
    id: "financial_insights",
    name: "FinancialInsights",
    use: "Control de gastos y reembolsos: resume sus movimientos de gastos registrados.",
    input: "Sus gastos y filtros de período",
    output: "Resumen de datos propios o aviso de falta de datos",
  },
  {
    id: "seguro_chat",
    name: "SeguroChat",
    use: "Responde preguntas sobre una póliza propia.",
    input: "Pregunta y póliza seleccionada",
    output: "Respuesta con citas o abstención",
  },
] as const;

const statusLabels: Record<string, string> = {
  answered: "Respondida",
  ready: "Lista",
  succeeded: "Completada",
  needs_review: "Requiere su revisión",
  processing: "En proceso",
  not_started: "Aún no iniciada",
  insufficient_info: "Información insuficiente; se abstuvo",
  blocked_by_validator: "Respuesta descartada por verificación",
  provider_error: "No se pudo completar",
  queued: "En espera",
  waiting_user: "Requiere una acción",
  unavailable: "No disponible",
  failed: "No se pudo completar",
};
const statusLabel = (value: string) => statusLabels[value] ?? "Consultada";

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

export default function AgentsPage() {
  const selection = usePolicySelection();
  const [result, setResult] = useState<Result | null>(null);
  const [conversationId, setConversationId] = useState("");
  const action = useAction();
  const interactions = useResource(
    ai.listInteractions,
    "No pudimos cargar el estado de las ejecuciones.",
  );
  const ownClaims = useResource(
    claims.listClaims,
    "No pudimos cargar sus trámites.",
  );
  const ownExpenses = useResource(
    finance.listExpenses,
    "No pudimos cargar sus gastos.",
  );
  const { policyId, versionId } = selection;
  const target = { policyId, versionId };

  async function run(event: FormEvent<HTMLFormElement>, agent: string) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setResult(null);
    const done = (
      status: string,
      mode: string,
      data: unknown,
      createdAt: string | null = null,
    ) => setResult({ agent, status, mode, data, createdAt });
    if (
      [
        "policy_reader",
        "coverage_ai",
        "exclusion_ai",
        "cost_advisor",
        "seguro_chat",
      ].includes(agent) &&
      (!policyId || !versionId)
    )
      return;
    if (agent === "policy_reader") {
      await action.run(
        (token) => ai.analyzePolicy(token, target, false),
        "No pudimos leer la póliza.",
        (value: Analysis) =>
          done(value.status, value.mode ?? "none", value, value.analyzedAt),
      );
    } else if (agent === "coverage_ai" || agent === "exclusion_ai") {
      const question = String(form.get("question") ?? "").trim();
      await action.run(
        (token) =>
          agent === "coverage_ai"
            ? ai.askCoverage(token, target, question)
            : ai.askExclusions(token, target, question),
        "No pudimos consultar su póliza.",
        (value: ai.Answer) => done(value.status, value.mode, value),
      );
    } else if (agent === "cost_advisor") {
      await action.run(
        (token) =>
          insights.estimateCost(token, policyId, {
            amount: String(form.get("amount") ?? ""),
            currency: String(form.get("currency") ?? "CRC") as "CRC" | "USD",
            versionId,
          }),
        "No pudimos estimar el gasto.",
        (value: CostEstimateReply) =>
          done(
            value.estimate.status,
            value.estimate.mode ?? "none",
            value.estimate,
            value.estimate.generatedAt,
          ),
      );
    } else if (agent === "claim_assistant" || agent === "document_check") {
      const claimId = String(form.get("claimId") ?? "");
      await action.run(
        (token) => insights.refreshClaimInsights(token, claimId),
        "No pudimos revisar el trámite.",
        (value: ClaimInsights) => {
          const view =
            agent === "document_check" ? value.documentCheck : value.guidance;
          done(view.status, view.mode ?? "none", view, view.generatedAt);
        },
      );
    } else if (agent === "financial_insights") {
      await action.run(
        (token) => insights.requestFinanceInsights(token),
        "No pudimos resumir sus finanzas.",
        (value: FinanceInsights) =>
          done(
            value.insights.status,
            value.insights.mode ?? "none",
            value.insights,
            value.insights.generatedAt,
          ),
      );
    } else {
      const question = String(form.get("question") ?? "").trim();
      await action.run(
        async (token) => {
          let id = conversationId;
          if (!id) {
            const created = await ai.createConversation(token, target);
            id = created.conversation.id;
            setConversationId(id);
          }
          return ai.sendMessage(token, id, question);
        },
        "No pudimos responder su consulta.",
        (value: { reply: ChatReply }) =>
          done(value.reply.status, value.reply.mode, value.reply),
      );
    }
    const latest = await interactions.reload();
    if (latest) {
      const match = latest.interactions.find((item) => item.agent === agent);
      if (match)
        setResult((current) =>
          current?.agent === agent
            ? {
                ...current,
                createdAt: match.createdAt,
                status: match.status,
                mode: match.mode,
              }
            : current,
        );
    }
  }

  const claimsList = ownClaims.data?.claims ?? [];
  const expenses = ownExpenses.data?.expenses ?? [];
  return (
    <main className="insurance-page phase-page">
      <p className="private-portal__eyebrow">Mis seguros</p>
      <h1>Agentes IA</h1>
      <p>
        Herramientas para consultar su póliza, trámites y gastos. Las respuestas
        se basan en sus datos y documentos.
      </p>
      <PolicyWorkspaceSelector selection={selection} />
      <ConsentGate>
        {(granted) => (
          <div className="phase-page__grid">
            {catalog.map((agent) => (
              <Card key={agent.id} aria-labelledby={`agent-${agent.id}`}>
                <h2 id={`agent-${agent.id}`}>{agent.name}</h2>
                <p>{agent.use}</p>
                <p>
                  <strong>Entrada:</strong> {agent.input}
                </p>
                <p>
                  <strong>Salida:</strong> {agent.output}
                </p>
                <form
                  className="insurance-form ai-form"
                  onSubmit={(event) => void run(event, agent.id)}
                >
                  {agent.id === "cost_advisor" && (
                    <>
                      <label>
                        Monto del gasto
                        <input
                          name="amount"
                          inputMode="decimal"
                          required
                          pattern="[0-9]+(\.[0-9]{1,2})?"
                        />
                      </label>
                      <label>
                        Moneda
                        <select name="currency">
                          <option value="CRC">CRC</option>
                          <option value="USD">USD</option>
                        </select>
                      </label>
                      <p>
                        El deducible, copago y límite se consultan de su póliza.
                        Si falta alguno, la estimación se abstiene.
                      </p>
                    </>
                  )}
                  {agent.id === "seguro_chat" && (
                    <>
                      <label>
                        Pregunta
                        <textarea
                          name="question"
                          required
                          minLength={3}
                          maxLength={800}
                        />
                      </label>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => setConversationId("")}
                      >
                        Nueva pregunta independiente
                      </Button>
                    </>
                  )}
                  {(agent.id === "claim_assistant" ||
                    agent.id === "document_check") && (
                    <label>
                      Trámite propio
                      <select name="claimId" required defaultValue="">
                        <option value="" disabled>
                          Seleccione un trámite
                        </option>
                        {claimsList.map((claim: ClaimTracking) => (
                          <option value={claim.id} key={claim.id}>
                            {claim.title} · {claim.eventDate}
                          </option>
                        ))}
                      </select>
                      {claimsList.length === 0 && (
                        <small>
                          Registre un trámite en{" "}
                          <Link to="/asegurado/reembolsos">Mis reembolsos</Link>{" "}
                          para usar este agente.
                        </small>
                      )}
                    </label>
                  )}
                  {agent.id === "financial_insights" && (
                    <p>
                      {expenses.length
                        ? `${expenses.length} movimientos propios disponibles.`
                        : "Aún no hay movimientos registrados."}{" "}
                      Registre gastos en{" "}
                      <Link to="/asegurado/finanzas">Mis finanzas</Link>.
                    </p>
                  )}
                  {agent.id === "policy_reader" && (
                    <p>
                      {selection.policies?.find((p) => p.id === policyId)
                        ?.policyType
                        ? POLICY_TYPES[
                            selection.policies.find((p) => p.id === policyId)!
                              .policyType
                          ]
                        : "Seleccione una póliza propia."}{" "}
                      · Análisis determinístico del documento.
                    </p>
                  )}
                  {(agent.id === "coverage_ai" ||
                    agent.id === "exclusion_ai") && (
                    <>
                      <label>
                        Pregunta sobre su póliza
                        <textarea
                          name="question"
                          required
                          minLength={3}
                          maxLength={800}
                        />
                      </label>
                      <p>
                        Se consultan las cláusulas confirmadas de su póliza.
                      </p>
                    </>
                  )}
                  <Button
                    type="submit"
                    loading={action.busy}
                    disabled={
                      !granted ||
                      ((
                        [
                          "policy_reader",
                          "coverage_ai",
                          "exclusion_ai",
                          "cost_advisor",
                          "seguro_chat",
                        ] as string[]
                      ).includes(agent.id) &&
                        !versionId) ||
                      ((agent.id === "claim_assistant" ||
                        agent.id === "document_check") &&
                        !claimsList.length) ||
                      (agent.id === "financial_insights" && !expenses.length)
                    }
                  >
                    {agent.id === "policy_reader"
                      ? "Leer mi póliza"
                      : "Ejecutar"}
                  </Button>
                </form>
              </Card>
            ))}
          </div>
        )}
      </ConsentGate>
      {action.error && <Alert tone="error">{action.error}</Alert>}
      {result && (
        <Card aria-live="polite">
          <h2>
            Resultado: {catalog.find((item) => item.id === result.agent)?.name}
          </h2>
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
          {result.agent === "policy_reader" && (
            <>
              {(result.data as Analysis).summary.map((item, i) => (
                <p key={i}>
                  {item.statement} · Páginas{" "}
                  {(item.pages ?? []).join(", ") || "No consta"}
                </p>
              ))}
              {(result.data as Analysis).clauses.some(
                (clause) => clause.quoteVerified,
              ) ? (
                <ul aria-label="Citas verificadas">
                  {(result.data as Analysis).clauses
                    .filter((clause) => clause.quoteVerified)
                    .map((clause) => (
                      <li key={clause.id}>
                        {clause.title}: {clause.quote} · Página{" "}
                        {clause.pageNumber}
                        {clause.sectionRef ? ` · ${clause.sectionRef}` : ""}
                      </li>
                    ))}
                </ul>
              ) : (
                <p>No se encontró una cita verificable para mostrar.</p>
              )}
              {(result.data as Analysis).status === "succeeded" && (
                <Link to={`/asegurado/polizas/${policyId}/analisis`}>
                  Ver análisis completo
                </Link>
              )}
            </>
          )}
          {result.agent === "coverage_ai" || result.agent === "exclusion_ai" ? (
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
          {result.agent === "document_check" ||
          result.agent === "claim_assistant" ||
          result.agent === "financial_insights" ? (
            <InsightResult view={result.data as InsightView<unknown>} />
          ) : null}
          {result.agent === "cost_advisor" && (
            <>
              {(
                result.data as InsightView<{
                  calculation:
                    | import("../../services/intelligenceService").CostCalculation
                    | null;
                  missingParameters?: string[];
                  explanation: Array<{
                    statement: string;
                    citations: Parameters<typeof Citations>[0]["citations"];
                  }> | null;
                }>
              ).data?.calculation ? (
                <CostBreakdown
                  calculation={
                    (
                      result.data as InsightView<{
                        calculation: import("../../services/intelligenceService").CostCalculation;
                      }>
                    ).data!.calculation!
                  }
                />
              ) : (
                <p role="status">
                  No se puede estimar con la información confirmada. Faltan:{" "}
                  {(
                    (
                      result.data as InsightView<{
                        missingParameters?: string[];
                      }>
                    ).data?.missingParameters ?? []
                  ).join(", ") || "datos de la póliza"}
                  .
                </p>
              )}
              <PointsList
                points={
                  (
                    result.data as InsightView<{
                      explanation: Array<{
                        statement: string;
                        citations: Parameters<typeof Citations>[0]["citations"];
                      }> | null;
                    }>
                  ).data?.explanation ?? []
                }
                label="Explicación"
              />
            </>
          )}
          {result.agent === "seguro_chat" && (
            <>
              <p>{(result.data as ChatReply).text ?? ""}</p>
              {(result.data as ChatReply).result.points.map((point, i) => (
                <div key={i}>
                  <p>{point.statement}</p>
                  <Citations citations={point.citations} target={target} />
                </div>
              ))}
              {(result.data as ChatReply).result.notFound.map((item) => (
                <p key={item}>No encontrado en el documento: {item}</p>
              ))}
              {(result.data as ChatReply).clarification && (
                <p>{(result.data as ChatReply).clarification}</p>
              )}
            </>
          )}
        </Card>
      )}
      <section aria-labelledby="runs-title">
        <h2 id="runs-title">Ejecuciones recientes</h2>
        {interactions.data?.interactions.slice(0, 8).map((run: Interaction) => (
          <p key={run.id}>
            {catalog.find((item) => item.id === run.agent)?.name ?? "Agente"} ·{" "}
            {run.status === "answered"
              ? "Respondida"
              : run.status === "insufficient_info"
                ? "Información insuficiente"
                : run.status === "blocked_by_validator"
                  ? "Respuesta descartada"
                  : "No se pudo completar"}{" "}
            ·{" "}
            {run.mode === "simulated"
              ? "Simulada"
              : run.mode === "none"
                ? "Sin modelo"
                : "Real"}{" "}
            · {formatDateTime(run.createdAt)}
          </p>
        ))}
      </section>
    </main>
  );
}
