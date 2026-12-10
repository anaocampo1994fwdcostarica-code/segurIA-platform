// Estimación de gastos dentro del análisis de la póliza. El cálculo lo hace SegurIA con el
// monto que usted indica; la inteligencia artificial solo explica el resultado.
import { useCallback, useState, type FormEvent } from "react";
import { Alert, Button, Card, FormField } from "../design-system";
import { useAction } from "../../hooks/useAction";
import { useResource } from "../../hooks/useResource";
import * as insights from "../../services/insightsService";
import type { Target } from "../../services/intelligenceService";
import type { CostData, InsightView } from "../../types/insights";
import CostBreakdown from "../intelligence/CostBreakdown";
import LoadState from "../intelligence/LoadState";
import InsightPanel from "./InsightPanel";
import PointsList from "./PointsList";
import { formatDateTime, formatMoney } from "../../utils/format";

const MISSING_LABELS: Record<string, string> = {
  deductible: "deducible",
  copay: "copago",
  limit: "tope",
};

function missingInfoMessage(missing: string[] = []): string {
  const labels = missing.map((name) => MISSING_LABELS[name]).filter(Boolean);
  const base =
    "Falta información en su póliza (deducible, copago o tope) para estimar este gasto";
  return labels.length > 0
    ? `${base}. Falta: ${labels.join(", ")}.`
    : `${base}.`;
}

const MONEY = /^\d{1,10}(\.\d{1,2})?$/;

export default function CostEstimate({ target }: { target: Target }) {
  const { policyId, versionId } = target;
  const [error, setError] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<InsightView<CostData> | null>(null);
  const [cached, setCached] = useState(false);
  const action = useAction();
  const loadHistory = useCallback(
    (token: string) => insights.listCostEstimates(token, policyId),
    [policyId],
  );
  const history = useResource(
    loadHistory,
    "No pudimos cargar sus estimaciones anteriores.",
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const amount = String(form.get("amount") ?? "").trim();
    const scenario = String(form.get("scenario") ?? "").trim();
    if (!MONEY.test(amount)) {
      setError("Indique el monto con punto decimal y sin separador de miles.");
      return;
    }
    setError(null);
    setEstimate(null);
    void action.run(
      (token) =>
        insights.estimateCost(token, policyId, {
          amount,
          currency: String(form.get("currency")) as "CRC" | "USD",
          versionId,
          ...(scenario && { scenario }),
        }),
      "No pudimos calcular la estimación.",
      (result) => {
        setEstimate(result.estimate);
        setCached(result.cached);
        void history.reload();
      },
    );
  }

  return (
    <Card aria-labelledby="cost-estimate-title">
      <h2 id="cost-estimate-title">Estimación de gastos</h2>
      <p>
        Indique el monto de un gasto para estimar cuánto podría pagar usted
        según su póliza. Es solo una estimación: la aseguradora decide.
      </p>
      <form className="insurance-form ai-form" onSubmit={submit} noValidate>
        <div className="ds-field">
          <label htmlFor="estimate-currency">Moneda</label>
          <select id="estimate-currency" name="currency" className="ds-input">
            <option value="CRC">Colones (CRC)</option>
            <option value="USD">Dólares (USD)</option>
          </select>
        </div>
        <FormField
          id="estimate-amount"
          name="amount"
          label="Monto del gasto"
          inputMode="decimal"
          autoComplete="off"
          required
          placeholder="Ej. 150000"
          hint="Use punto decimal, sin separador de miles."
        />
        <FormField
          id="estimate-scenario"
          name="scenario"
          label="Situación (opcional)"
          maxLength={300}
          hint="Hasta 300 caracteres. No incluya datos personales."
        />
        <Button type="submit" loading={action.busy}>
          Calcular estimación
        </Button>
      </form>
      {(error ?? action.error) && (
        <Alert tone="error">{error ?? action.error}</Alert>
      )}
      <div aria-live="polite">
        {estimate && (
          <InsightPanel
            view={estimate}
            title="Resultado de la estimación"
            disclaimer={estimate.data?.disclaimer}
          >
            {(data) => (
              <>
                {cached && (
                  <p className="ds-note">
                    Es el resultado guardado de una estimación igual.
                  </p>
                )}
                {data.calculation ? (
                  <CostBreakdown calculation={data.calculation} />
                ) : (
                  <Alert tone="warning">
                    {missingInfoMessage(data.missingParameters)}
                  </Alert>
                )}
                <PointsList
                  points={data.explanation ?? []}
                  target={target}
                  label="Explicación"
                />
              </>
            )}
          </InsightPanel>
        )}
      </div>
      <section aria-labelledby="cost-history-title">
        <h3 id="cost-history-title">Estimaciones anteriores</h3>
        {!history.data ? (
          <LoadState
            error={history.error}
            label="Cargando estimaciones anteriores"
            onRetry={() => void history.reload()}
          />
        ) : history.data.estimates.length === 0 ? (
          <p>Todavía no ha calculado estimaciones.</p>
        ) : (
          <ul className="ai-list">
            {history.data.estimates.map((item) => (
              <li key={item.id}>
                {item.calculation ? (
                  <>
                    <strong>
                      {formatMoney(
                        item.calculation.amount,
                        item.calculation.currency,
                      )}
                    </strong>
                    <span>
                      A su cargo:{" "}
                      {formatMoney(
                        item.calculation.estimatedOutOfPocket,
                        item.calculation.currency,
                      )}{" "}
                      · {formatDateTime(item.createdAt)}
                      {item.mode === "simulated" ? " · Simulada" : ""}
                    </span>
                  </>
                ) : (
                  <span>
                    Sin cálculo: falta información en su póliza ·{" "}
                    {formatDateTime(item.createdAt)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </Card>
  );
}
