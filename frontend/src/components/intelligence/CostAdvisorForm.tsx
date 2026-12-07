// CostAdvisor: el backend calcula de forma determinista; la IA solo explica con citas.
import { useState, type FormEvent } from "react";
import { Alert, Button, Card, FormField } from "../design-system";
import { useAction } from "../../hooks/useAction";
import * as ai from "../../services/intelligenceService";
import CostResult from "./CostResult";

const MONEY = /^\d{1,10}(\.\d{1,2})?$/;
const MONEY_HINT = "Use punto decimal, sin separador de miles.";
const FIELDS = [
  { name: "amount", label: "Monto del gasto", required: true },
  { name: "deductible", label: "Deducible", required: true },
  { name: "copayPercent", label: "Copago porcentual (opcional)" },
  { name: "copayFixed", label: "Copago fijo (opcional)" },
  { name: "limit", label: "Tope de cobertura (opcional)" },
] as const;

export default function CostAdvisorForm({
  target,
  canRun,
  onDone,
}: {
  target: ai.Target;
  canRun: boolean;
  onDone: () => void;
}) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [reply, setReply] = useState<ai.CostReply | null>(null);
  const action = useAction();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const next: Record<string, string> = {};
    for (const field of FIELDS) {
      const raw = value(field.name);
      if (!raw) {
        if ("required" in field) next[field.name] = "Este dato es obligatorio.";
      } else if (!MONEY.test(raw)) next[field.name] = MONEY_HINT;
      else if (field.name === "copayPercent" && Number(raw) > 100)
        next[field.name] = "El porcentaje va de 0 a 100.";
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    const input: ai.CostInput = {
      ...target,
      currency: value("currency") as "CRC" | "USD",
      amount: value("amount"),
      deductible: value("deductible"),
      ...(value("copayPercent") && {
        copayPercent: Number(value("copayPercent")),
      }),
      ...(value("copayFixed") && { copayFixed: value("copayFixed") }),
      limit: value("limit") || null,
    };
    setReply(null);
    void action.run(
      (token) => ai.adviseCost(token, input),
      "No pudimos calcular la estimación.",
      (result) => {
        setReply(result);
        onDone();
      },
    );
  }

  return (
    <Card id="cost-advisor" aria-labelledby="cost-advisor-title">
      <h2 id="cost-advisor-title">CostAdvisor: estimar un gasto</h2>
      <p>Indique los valores y verifíquelos contra su póliza.</p>
      <form className="insurance-form ai-form" onSubmit={submit} noValidate>
        <div className="ds-field">
          <label htmlFor="cost-currency">Moneda</label>
          <select id="cost-currency" name="currency" className="ds-input">
            <option value="CRC">Colones (CRC)</option>
            <option value="USD">Dólares (USD)</option>
          </select>
        </div>
        {FIELDS.map((field) => (
          <FormField
            key={field.name}
            id={`cost-${field.name}`}
            name={field.name}
            label={field.label}
            inputMode="decimal"
            autoComplete="off"
            required={"required" in field}
            error={errors[field.name]}
          />
        ))}
        <Button type="submit" loading={action.busy} disabled={!canRun}>
          Calcular estimación
        </Button>
      </form>
      {action.error && <Alert tone="error">{action.error}</Alert>}
      <div aria-live="polite">
        {reply && <CostResult reply={reply} target={target} />}
      </div>
    </Card>
  );
}
