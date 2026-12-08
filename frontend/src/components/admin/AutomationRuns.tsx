import { useCallback, useRef, useState } from "react";
import { useResource } from "../../hooks/useResource";
import {
  listAutomationRuns,
  type AutomationRunStatus,
  type AutomationWorkflow,
  type EmailDelivery,
} from "../../services/platformService";
import { Button, Card } from "../design-system";
import LoadState from "../intelligence/LoadState";
import SelectField from "../knowledge/SelectField";
import AutomationRunItem from "./AutomationRunItem";
import { runStatus, workflowLabels } from "./automationLabels";
import EmailDeliverySummary from "./EmailDeliverySummary";

const PAGE_SIZE = 10;
const workflowOptions: Array<[string, string]> = [
  ["", "Todas las automatizaciones"],
  ...Object.entries(workflowLabels),
];
const statusOptions: Array<[string, string]> = [
  ["", "Todos los estados"],
  ...Object.entries(runStatus).map(([value, { label }]): [string, string] => [
    value,
    label,
  ]),
];

/** Consulta de solo lectura de las ejecuciones de automatizaciones (RF-27). */
export default function AutomationRuns() {
  const [workflow, setWorkflow] = useState<AutomationWorkflow | "">("");
  const [status, setStatus] = useState<AutomationRunStatus | "">("");
  const [page, setPage] = useState(1);
  // Se conserva entre filtros y páginas para que el resumen no parpadee.
  const [delivery, setDelivery] = useState<EmailDelivery | null>(null);
  const resultsHeading = useRef<HTMLHeadingElement>(null);

  const load = useCallback(
    async (token: string) => {
      const response = await listAutomationRuns(token, {
        workflow,
        status,
        page,
        pageSize: PAGE_SIZE,
      });
      setDelivery(response.emailDelivery);
      return response;
    },
    [workflow, status, page],
  );
  const { data, error, reload } = useResource(
    load,
    "No pudimos cargar las ejecuciones.",
  );
  const pages = data
    ? Math.max(1, Math.ceil(data.total / data.pageSize))
    : null;

  function goTo(next: number) {
    setPage(next);
    // Los botones se deshabilitan al cargar: el foco pasa a los resultados.
    resultsHeading.current?.focus();
  }

  return (
    <Card className="automation-runs" aria-labelledby="automation-runs-title">
      <h2 id="automation-runs-title">Ejecuciones de automatizaciones</h2>
      <p>
        Aquí solo aparecen las ejecuciones que llegaron al servidor. Las que
        nunca llegaron constan únicamente en n8n.
      </p>
      {delivery && <EmailDeliverySummary delivery={delivery} />}
      <h3 ref={resultsHeading} tabIndex={-1}>
        Historial de ejecuciones
      </h3>
      <div className="phase-filters">
        <SelectField
          id="automation-workflow"
          label="Automatización"
          options={workflowOptions}
          value={workflow}
          onChange={(event) => {
            setWorkflow(event.target.value as AutomationWorkflow | "");
            setPage(1);
          }}
        />
        <SelectField
          id="automation-status"
          label="Estado de la ejecución"
          options={statusOptions}
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as AutomationRunStatus | "");
            setPage(1);
          }}
        />
      </div>
      <p className="phase-muted" role="status">
        {data && `Ejecuciones encontradas: ${data.total}`}
      </p>
      {!data ? (
        <LoadState
          error={error}
          label="Cargando ejecuciones"
          onRetry={() => void reload()}
        />
      ) : data.items.length ? (
        <ol className="automation-list">
          {data.items.map((run) => (
            <AutomationRunItem key={run.id} run={run} />
          ))}
        </ol>
      ) : (
        <p>
          {workflow || status
            ? "No hay ejecuciones que coincidan con los filtros."
            : "Todavía no hay ejecuciones registradas en el servidor."}
        </p>
      )}
      <nav
        className="automation-pagination"
        aria-label="Paginación de ejecuciones"
      >
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={!data || page <= 1}
          onClick={() => goTo(page - 1)}
        >
          Anterior
        </Button>
        <span>
          Página {page}
          {pages !== null && ` de ${pages}`}
        </span>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={pages === null || page >= pages}
          onClick={() => goTo(page + 1)}
        >
          Siguiente
        </Button>
      </nav>
    </Card>
  );
}
