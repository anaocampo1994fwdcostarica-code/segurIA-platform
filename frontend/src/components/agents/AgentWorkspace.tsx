// Trabajo con un agente: datos propios que necesita, consentimiento, formulario y resultado.
// Solo un envío del formulario llama a la IA: ni el montaje ni la navegación ejecutan nada.
// Se monta con `key={agent.id}` para no arrastrar estado entre agentes.
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useAction } from "../../hooks/useAction";
import {
  usePolicySelection,
  type PolicySelection,
} from "../../hooks/usePolicySelection";
import { useResource } from "../../hooks/useResource";
import * as claims from "../../services/claimsService";
import * as finance from "../../services/financeService";
import * as ai from "../../services/intelligenceService";
import * as insights from "../../services/insightsService";
import CostAdvisorPanel from "../cost/CostAdvisorPanel";
import { Alert, Button, Card } from "../design-system";
import PolicyWorkspaceSelector from "../insurance/PolicyWorkspaceSelector";
import ConsentGate from "../intelligence/ConsentGate";
import LoadState from "../intelligence/LoadState";
import { POLICY_TYPES } from "../intelligence/labels";
import AgentResult, { type AgentRun } from "./AgentResult";
import RecentRuns from "./RecentRuns";
import type { AgentId, AgentInfo } from "./catalog";

const POLICY_AGENTS: readonly AgentId[] = [
  "policy_reader",
  "coverage_ai",
  "exclusion_ai",
  "cost_advisor",
];

type OwnData<T> = {
  data: T | null;
  error: string | null;
  reload: () => Promise<unknown>;
};

function ClaimField({
  resource,
}: {
  resource: OwnData<{ claims: claims.ClaimTracking[] }>;
}) {
  const list = resource.data?.claims;
  if (!list)
    return (
      <LoadState
        error={resource.error}
        label="Cargando sus trámites"
        onRetry={() => void resource.reload()}
      />
    );
  return (
    <label>
      Trámite propio
      <select name="claimId" required defaultValue="">
        <option value="" disabled>
          Seleccione un trámite
        </option>
        {list.map((claim) => (
          <option value={claim.id} key={claim.id}>
            {claim.title} · {claim.eventDate}
          </option>
        ))}
      </select>
      {list.length === 0 && (
        <small>
          Registre un trámite en{" "}
          <Link to="/asegurado/reembolsos">Mis reembolsos</Link> para usar este
          agente.
        </small>
      )}
    </label>
  );
}

function ExpensesNote({
  resource,
}: {
  resource: OwnData<{ expenses: unknown[] }>;
}) {
  const count = resource.data?.expenses.length;
  if (count === undefined)
    return (
      <LoadState
        error={resource.error}
        label="Cargando sus movimientos"
        onRetry={() => void resource.reload()}
      />
    );
  return (
    <p>
      {count
        ? `${count} movimientos propios disponibles.`
        : "Aún no hay movimientos registrados."}{" "}
      Registre gastos en <Link to="/asegurado/finanzas">Mis finanzas</Link>.
    </p>
  );
}

function PolicyNote({ selection }: { selection: PolicySelection }) {
  const type = selection.policies?.find(
    (policy) => policy.id === selection.policyId,
  )?.policyType;
  return (
    <p>
      {type ? POLICY_TYPES[type] : "Seleccione una póliza propia."} · Análisis
      determinístico del documento.
    </p>
  );
}

export default function AgentWorkspace({ agent }: { agent: AgentInfo }) {
  const needsPolicy = POLICY_AGENTS.includes(agent.id);
  const needsClaim =
    agent.id === "claim_assistant" || agent.id === "document_check";
  const needsExpenses = agent.id === "financial_insights";
  const asksQuestion =
    agent.id === "coverage_ai" || agent.id === "exclusion_ai";

  // Cada agente carga solo los datos que usa.
  const selection = usePolicySelection("", "", needsPolicy);
  const ownClaims = useResource(
    needsClaim ? claims.listClaims : null,
    "No pudimos cargar sus trámites.",
  );
  const ownExpenses = useResource(
    needsExpenses ? finance.listExpenses : null,
    "No pudimos cargar sus gastos.",
  );
  const interactions = useResource(
    ai.listInteractions,
    "No pudimos cargar el estado de las ejecuciones.",
  );
  const action = useAction();
  const [result, setResult] = useState<AgentRun | null>(null);
  const { policyId, versionId } = selection;
  const target = { policyId, versionId };
  const missingData =
    (needsPolicy && !versionId) ||
    (needsClaim && !ownClaims.data?.claims.length) ||
    (needsExpenses && !ownExpenses.data?.expenses.length);

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setResult(null);
    if (needsPolicy && (!policyId || !versionId)) return;
    const done = (
      status: string,
      mode: string,
      data: unknown,
      createdAt: string | null = null,
    ) => setResult({ status, mode, data, createdAt });
    if (agent.id === "policy_reader") {
      await action.run(
        (token) => ai.analyzePolicy(token, target, false),
        "No pudimos leer la póliza.",
        (value: ai.Analysis) =>
          done(value.status, value.mode ?? "none", value, value.analyzedAt),
      );
    } else if (asksQuestion) {
      const question = String(form.get("question") ?? "").trim();
      await action.run(
        (token) =>
          agent.id === "coverage_ai"
            ? ai.askCoverage(token, target, question)
            : ai.askExclusions(token, target, question),
        "No pudimos consultar su póliza.",
        (value: ai.Answer) => done(value.status, value.mode, value),
      );
    } else if (needsClaim) {
      const claimId = String(form.get("claimId") ?? "");
      await action.run(
        (token) => insights.refreshClaimInsights(token, claimId),
        "No pudimos revisar el trámite.",
        (value: insights.ClaimInsights) => {
          const view =
            agent.id === "document_check"
              ? value.documentCheck
              : value.guidance;
          done(view.status, view.mode ?? "none", view, view.generatedAt);
        },
      );
    } else {
      await action.run(
        (token) => insights.requestFinanceInsights(token),
        "No pudimos resumir sus finanzas.",
        (value: insights.FinanceInsights) =>
          done(
            value.insights.status,
            value.insights.mode ?? "none",
            value.insights,
            value.insights.generatedAt,
          ),
      );
    }
    const latest = await interactions.reload();
    const match = latest?.interactions.find((item) => item.agent === agent.id);
    if (match)
      setResult(
        (current) =>
          current && {
            ...current,
            createdAt: match.createdAt,
            status: match.status,
            mode: match.mode,
          },
      );
  }

  return (
    <>
      <Card aria-labelledby={`agent-${agent.id}`}>
        <h1 id={`agent-${agent.id}`}>{agent.title}</h1>
        <small className="agent-technical-name">Agente: {agent.name}</small>
        <p>{agent.description}</p>
        <p>
          <strong>Entrada:</strong> {agent.input}
        </p>
        <p>
          <strong>Salida:</strong> {agent.output}
        </p>
        <p>
          <strong>Cuándo actúa:</strong> {agent.when}
        </p>
        {needsPolicy && <PolicyWorkspaceSelector selection={selection} />}
        <ConsentGate>
          {(granted) =>
            agent.id === "cost_advisor" ? (
              <CostAdvisorPanel
                policyId={policyId}
                versionId={versionId}
                onCalculated={() => void interactions.reload()}
              />
            ) : (
              <form
                className="insurance-form ai-form"
                onSubmit={(event) => void run(event)}
              >
                {needsClaim && <ClaimField resource={ownClaims} />}
                {needsExpenses && <ExpensesNote resource={ownExpenses} />}
                {agent.id === "policy_reader" && (
                  <PolicyNote selection={selection} />
                )}
                {asksQuestion && (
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
                    <p>Se consultan las cláusulas confirmadas de su póliza.</p>
                  </>
                )}
                <Button
                  type="submit"
                  loading={action.busy}
                  disabled={!granted || missingData}
                >
                  {agent.id === "policy_reader" ? "Leer mi póliza" : "Ejecutar"}
                </Button>
              </form>
            )
          }
        </ConsentGate>
        {action.error && <Alert tone="error">{action.error}</Alert>}
        {result && (
          <AgentResult
            agent={agent}
            result={result}
            policyId={policyId}
            versionId={versionId}
            onExplained={() => void interactions.reload()}
          />
        )}
      </Card>
      <RecentRuns resource={interactions} agentId={agent.id} />
    </>
  );
}
