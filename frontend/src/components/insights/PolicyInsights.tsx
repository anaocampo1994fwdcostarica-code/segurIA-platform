// Coberturas y exclusiones se presentan desde las clÃ¡usulas verificadas del lector local.
import { useAction } from "../../hooks/useAction";
import { Card } from "../design-system";
import type {
  Analysis,
  Clause,
  Target,
} from "../../services/intelligenceService";
import { refreshPolicyAnalysis } from "../../services/intelligenceService";
import type {
  InsightKind,
  InsightView,
  ProfileData,
} from "../../types/insights";
import InsightPanel from "./InsightPanel";
import PointsList, { TextSection } from "./PointsList";
import { Alert, Button } from "../design-system";

const SOURCE_NOTE = "Lectura automática del documento, sin modelo de IA.";
const DISCLAIMER =
  "La lectura organiza el texto encontrado. La aseguradora determina si una atención está cubierta.";

function profile(analysis: Analysis, included: Clause["clauseType"][]) {
  const selected = analysis.clauses.filter((clause) =>
    included.includes(clause.clauseType),
  );
  const verified = selected.filter((clause) => clause.quoteVerified);
  const data: ProfileData = {
    points: verified.map((clause) => ({
      statement: clause.title,
      citations: [
        {
          ref: clause.id,
          type: "clause",
          id: clause.id,
          quote: clause.quote,
          title: clause.title,
          pageNumber: clause.pageNumber,
          sectionRef: clause.sectionRef,
          sourceUrl: null,
          verifiedAt: null,
        },
      ],
    })),
    notFound: selected.length === 0 ? ["No encontrado en el documento."] : [],
    needsConfirmation:
      selected.length > verified.length
        ? ["No se pudo verificar una o más citas completas en el documento."]
        : [],
    disclaimer: DISCLAIMER,
  };
  return data;
}

function view(
  kind: InsightKind,
  data: ProfileData,
  analysis: Analysis,
): InsightView<ProfileData> {
  return {
    kind,
    status: "ready",
    reason: null,
    stale: analysis.readerStale,
    generatedAt: analysis.analyzedAt,
    mode: "none",
    canRequest: true,
    data,
  };
}

export default function PolicyInsights({
  target,
  analysis,
  onUpdated,
  disabled = false,
}: {
  target: Target;
  analysis: Analysis;
  onUpdated: (analysis: Analysis) => void;
  disabled?: boolean;
}) {
  const refresh = useAction();
  const coverage = view(
    "coverage",
    profile(analysis, ["coverage", "limit", "deductible", "copay"]),
    analysis,
  );
  const exclusions = view(
    "exclusions",
    profile(analysis, ["exclusion", "limit", "waiting_period"]),
    analysis,
  );
  const update = () =>
    void refresh.run(
      (token) => refreshPolicyAnalysis(token, target),
      "No pudimos volver a leer el documento.",
      onUpdated,
    );

  return (
    <Card aria-labelledby="policy-insights-title">
      <h2 id="policy-insights-title">
        {analysis.confirmed
          ? "Coberturas y exclusiones"
          : "Lectura automática del documento"}
      </h2>
      {analysis.confirmed && (
        <>
          {analysis.readerStale && (
            <p role="status">
              Este resultado se extrajo con una versiÃ³n anterior del lector.
              Puede actualizarlo para volver a revisar el documento.
            </p>
          )}
          <InsightPanel
            view={coverage}
            disclaimer={coverage.data?.disclaimer}
            originNote={SOURCE_NOTE}
          >
            {(data) => (
              <>
                <PointsList
                  points={data.points}
                  target={target}
                  label="Coberturas encontradas en su póliza"
                />
                <TextSection
                  tone="missing"
                  title="No encontrado"
                  items={data.notFound}
                />
                <TextSection
                  tone="confirm"
                  title="Citas por verificar"
                  items={data.needsConfirmation}
                />
              </>
            )}
          </InsightPanel>
          <InsightPanel
            view={exclusions}
            disclaimer={exclusions.data?.disclaimer}
            originNote={SOURCE_NOTE}
          >
            {(data) => (
              <>
                <PointsList
                  points={data.points}
                  target={target}
                  label="Exclusiones, límites y períodos encontrados en su póliza"
                />
                <TextSection
                  tone="missing"
                  title="No encontrado"
                  items={data.notFound}
                />
                <TextSection
                  tone="confirm"
                  title="Citas por verificar"
                  items={data.needsConfirmation}
                />
              </>
            )}
          </InsightPanel>
        </>
      )}
      <div className="ai-stack">
        <div className="insurance-actions">
          <Button
            type="button"
            variant="secondary"
            loading={refresh.busy}
            disabled={disabled}
            onClick={update}
          >
            Actualizar análisis
          </Button>
        </div>
        {refresh.busy && <p role="status">Volviendo a leer el documento…</p>}
        <p className="ds-note">
          Actualizar análisis vuelve a leer el PDF y reemplaza la lectura
          anterior sin consultar un modelo de IA.
        </p>
        {refresh.error && <Alert tone="error">{refresh.error}</Alert>}
      </div>
    </Card>
  );
}
