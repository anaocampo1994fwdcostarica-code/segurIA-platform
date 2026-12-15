// Dentro de un trámite de Reembolsos: qué le falta entregar y orientación sobre los
// próximos pasos. Solo se lee lo guardado; actualizar es una acción explícita.
import { useCallback } from "react";
import { useAction } from "../../hooks/useAction";
import { useResource } from "../../hooks/useResource";
import * as insights from "../../services/insightsService";
import type { Target } from "../../services/intelligenceService";
import type { DocumentCheckData, GuidanceData } from "../../types/insights";
import LoadState from "../intelligence/LoadState";
import Citations from "../intelligence/Citations";
import ClaimOrientationView from "./ClaimOrientationView";
import InsightPanel from "./InsightPanel";
import InsurerContacts from "./InsurerContacts";
import PointsList, { TextSection } from "./PointsList";
import RefreshControls from "./RefreshControls";
import { formatDate } from "../../utils/format";

const ITEM_STATUS = {
  present: "Entregado",
  missing: "Falta",
  unknown: "Sin confirmar",
} as const;

function Check({ data, target }: { data: DocumentCheckData; target?: Target }) {
  return (
    <>
      <p>
        {data.missingCount === 0
          ? "No hay requisitos confirmados sin documento. La aseguradora decide si son suficientes."
          : `Le falta${data.missingCount === 1 ? "" : "n"} ${data.missingCount} requisito${data.missingCount === 1 ? "" : "s"}.`}
      </p>
      <ul aria-label="Requisitos documentales">
        {data.items.map((item) => (
          <li key={item.requirementId}>
            <strong>{item.label}</strong> · {ITEM_STATUS[item.status]}
            {item.note && <p>{item.note}</p>}
            <Citations citations={item.citations} target={target} />
          </li>
        ))}
      </ul>
    </>
  );
}

function Guidance({ data, target }: { data: GuidanceData; target?: Target }) {
  return (
    <>
      {data.nextSteps.length > 0 && (
        <div className="ai-section ai-section--found">
          <h4>Próximos pasos</h4>
          <ol>
            {data.nextSteps.map((step, index) => (
              <li key={index}>
                {step.text}
                {step.referenceDate && (
                  <span className="ds-note">
                    {" "}
                    · Fecha de referencia:{" "}
                    {formatDate(step.referenceDate.slice(0, 10))}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
      <PointsList points={data.points} target={target} label="Orientación" />
      <TextSection
        tone="confirm"
        title="Confirme con su aseguradora"
        items={data.needsConfirmation}
      />
    </>
  );
}

export default function ClaimInsights({
  claimId,
  target,
}: {
  claimId: string;
  target?: Target;
}) {
  const load = useCallback(
    (token: string) => insights.getClaimInsights(token, claimId),
    [claimId],
  );
  const resource = useResource(load, "No pudimos cargar el análisis.");
  const refresh = useAction();
  const data = resource.data;
  if (!data)
    return (
      <LoadState
        error={resource.error}
        label="Cargando el análisis del trámite"
        onRetry={() => void resource.reload()}
      />
    );
  return (
    <div className="phase-agent ai-stack">
      {data.orientation && (
        <ClaimOrientationView orientation={data.orientation} />
      )}
      <InsightPanel
        view={data.documentCheck}
        disclaimer={data.documentCheck.data?.disclaimer}
      >
        {(check) => <Check data={check} target={target} />}
      </InsightPanel>
      <InsightPanel
        view={data.guidance}
        disclaimer={data.guidance.data?.disclaimer}
      >
        {(guidance) => <Guidance data={guidance} target={target} />}
      </InsightPanel>
      <InsurerContacts contacts={data.contacts ?? []} />
      <RefreshControls
        views={[data.documentCheck, data.guidance]}
        busy={refresh.busy}
        error={refresh.error ?? resource.error}
        onCheck={() => void resource.reload()}
        onRefresh={() =>
          void refresh.run(
            (token) => insights.refreshClaimInsights(token, claimId),
            "No pudimos solicitar el análisis.",
            resource.setData,
          )
        }
      />
    </div>
  );
}
