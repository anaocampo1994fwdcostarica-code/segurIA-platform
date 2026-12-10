// Coberturas y exclusiones de una versión de póliza. Al abrir solo se lee lo guardado;
// un análisis nuevo se pide únicamente con el botón.
import { useCallback } from "react";
import { Card } from "../design-system";
import { useAction } from "../../hooks/useAction";
import { useResource } from "../../hooks/useResource";
import * as insights from "../../services/insightsService";
import type { Target } from "../../services/intelligenceService";
import type { ProfileData } from "../../types/insights";
import LoadState from "../intelligence/LoadState";
import InsightPanel from "./InsightPanel";
import PointsList, { TextSection } from "./PointsList";
import RefreshControls from "./RefreshControls";

function Profile({ data, target }: { data: ProfileData; target: Target }) {
  return (
    <>
      <PointsList
        points={data.points}
        target={target}
        label="Encontrado en su póliza"
      />
      <TextSection tone="missing" title="No encontrado" items={data.notFound} />
      <TextSection
        tone="confirm"
        title="Confirme con su aseguradora"
        items={data.needsConfirmation}
      />
    </>
  );
}

export default function PolicyInsights({ target }: { target: Target }) {
  const { policyId, versionId } = target;
  const load = useCallback(
    (token: string) => insights.getPolicyInsights(token, policyId, versionId),
    [policyId, versionId],
  );
  const resource = useResource(load, "No pudimos cargar el análisis.");
  const refresh = useAction();
  const data = resource.data;

  return (
    <Card aria-labelledby="policy-insights-title">
      <h2 id="policy-insights-title">Coberturas y exclusiones</h2>
      {!data ? (
        <LoadState
          error={resource.error}
          label="Cargando el análisis"
          onRetry={() => void resource.reload()}
        />
      ) : (
        <>
          <InsightPanel
            view={data.coverage}
            disclaimer={data.coverage.data?.disclaimer}
          >
            {(profile) => <Profile data={profile} target={target} />}
          </InsightPanel>
          <InsightPanel
            view={data.exclusions}
            disclaimer={data.exclusions.data?.disclaimer}
          >
            {(profile) => <Profile data={profile} target={target} />}
          </InsightPanel>
          <RefreshControls
            views={[data.coverage, data.exclusions]}
            busy={refresh.busy}
            error={refresh.error ?? resource.error}
            onCheck={() => void resource.reload()}
            onRefresh={() =>
              void refresh.run(
                (token) =>
                  insights.refreshPolicyInsights(token, policyId, versionId),
                "No pudimos solicitar el análisis.",
                (result) => resource.setData({ ...data, ...result }),
              )
            }
          />
        </>
      )}
    </Card>
  );
}
