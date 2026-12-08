import { useState, type ChangeEvent, type FormEvent } from "react";
import type {
  AuditAction,
  AuditLogFilters,
  AuditOutcome,
} from "../../services/platformService";
import { Alert, Button, FormField } from "../design-system";
import SelectField from "../knowledge/SelectField";
import { actionLabels, outcomeLabels } from "./auditLabels";

const actionOptions: Array<[string, string]> = [
  ["", "Todas las acciones"],
  ...Object.entries(actionLabels),
];
const outcomeOptions: Array<[string, string]> = [
  ["", "Todos los resultados"],
  ...Object.entries(outcomeLabels).map(
    ([value, { label }]): [string, string] => [value, label],
  ),
];

/** Los días se interpretan en Costa Rica (UTC-6, sin horario de verano). */
const toIso = (day: string, time: string) =>
  day ? new Date(`${day}T${time}-06:00`).toISOString() : "";

const EMPTY = { action: "", outcome: "", actorId: "", from: "", to: "" };

/** Se aplican al enviar: así no se consulta con cada tecla del identificador o la fecha. */
export default function AuditLogFilterForm({
  onApply,
}: {
  onApply: (filters: AuditLogFilters) => void;
}) {
  const [values, setValues] = useState(EMPTY);
  const [error, setError] = useState("");
  const set =
    (key: keyof typeof EMPTY) =>
    (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      const { value } = event.target;
      setValues((current) => ({ ...current, [key]: value }));
    };

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { action, outcome, actorId, from, to } = values;
    if (from && to && from > to) {
      setError("La fecha inicial no puede ser posterior a la final.");
      return;
    }
    setError("");
    onApply({
      action: action as AuditAction | "",
      outcome: outcome as AuditOutcome | "",
      actorId: actorId.trim(),
      from: toIso(from, "00:00:00.000"),
      to: toIso(to, "23:59:59.999"),
    });
  }

  return (
    <form aria-label="Filtros de auditoría" onSubmit={submit} noValidate>
      <div className="phase-filters">
        <SelectField
          id="audit-action"
          label="Acción"
          options={actionOptions}
          value={values.action}
          onChange={set("action")}
        />
        <SelectField
          id="audit-outcome"
          label="Resultado"
          options={outcomeOptions}
          value={values.outcome}
          onChange={set("outcome")}
        />
        <FormField
          id="audit-actor"
          label="Identificador del actor"
          autoComplete="off"
          value={values.actorId}
          onChange={set("actorId")}
        />
        <FormField
          id="audit-from"
          label="Desde (Costa Rica)"
          type="date"
          value={values.from}
          onChange={set("from")}
        />
        <FormField
          id="audit-to"
          label="Hasta (Costa Rica)"
          type="date"
          value={values.to}
          onChange={set("to")}
        />
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      <div className="audit-log__actions">
        <Button type="submit" size="sm">
          Aplicar filtros
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            setValues(EMPTY);
            setError("");
            onApply({});
          }}
        >
          Limpiar filtros
        </Button>
      </div>
    </form>
  );
}
