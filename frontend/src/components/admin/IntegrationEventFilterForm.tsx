import { useState, type FormEvent } from "react";
import type {
  IntegrationEventFilters,
  IntegrationOutcome,
  IntegrationService,
} from "../../services/platformService";
import { Button } from "../design-system";
import SelectField from "../knowledge/SelectField";
import { outcomeLabels, serviceLabels } from "./integrationLabels";

const serviceOptions: Array<[string, string]> = [
  ["", "Todos los servicios"],
  ...Object.entries(serviceLabels),
];
const outcomeOptions: Array<[string, string]> = [
  ["", "Todos los resultados"],
  ...Object.entries(outcomeLabels).map(
    ([value, { label }]): [string, string] => [value, label],
  ),
];

export default function IntegrationEventFilterForm({
  onApply,
}: {
  onApply: (filters: IntegrationEventFilters) => void;
}) {
  const [service, setService] = useState("");
  const [outcome, setOutcome] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onApply({
      service: service as IntegrationService | "",
      outcome: outcome as IntegrationOutcome | "",
    });
  }

  return (
    <form aria-label="Filtros de integraciones" onSubmit={submit}>
      <div className="phase-filters">
        <SelectField
          id="integration-service"
          label="Servicio"
          options={serviceOptions}
          value={service}
          onChange={(event) => setService(event.target.value)}
        />
        <SelectField
          id="integration-outcome"
          label="Resultado"
          options={outcomeOptions}
          value={outcome}
          onChange={(event) => setOutcome(event.target.value)}
        />
      </div>
      <div className="audit-log__actions">
        <Button type="submit" size="sm">
          Filtrar eventos
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            setService("");
            setOutcome("");
            onApply({});
          }}
        >
          Quitar filtros
        </Button>
      </div>
    </form>
  );
}
