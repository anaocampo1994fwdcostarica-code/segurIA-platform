// Marco común de un resultado de análisis: título, estado, origen, limitaciones y fecha.
// Nunca muestra nombres técnicos ni identificadores; el contenido lo pinta quien lo usa.
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Badge } from "../design-system";
import type { InsightView } from "../../types/insights";
import { describeInsight, INSIGHT_TITLES, ORIGIN_NOTES } from "./insightLabels";
import { formatDateTime } from "../../utils/format";

export default function InsightPanel<T>({
  view,
  title,
  disclaimer,
  originNote,
  children,
  fallback,
  headingLevel = 3,
}: {
  view: InsightView<T>;
  title?: string;
  /** Limitaciones del resultado (viene dentro de `data`). */
  disclaimer?: string;
  /** Origen concreto cuando el resultado procede de una lectura determinÃ­stica. */
  originNote?: string;
  children?: (data: T) => ReactNode;
  /** Se muestra cuando no hay un resultado que enseñar. */
  fallback?: ReactNode;
  headingLevel?: 2 | 3;
}) {
  const state = describeInsight(view);
  const Heading = `h${headingLevel}` as "h2" | "h3";
  const heading = title ?? INSIGHT_TITLES[view.kind];
  const showData = view.data !== null && view.status !== "failed";
  return (
    <section
      className="ai-stack"
      aria-label={heading}
      data-insight-kind={view.kind}
    >
      <Heading>{heading}</Heading>
      <p>
        <Badge tone={state.tone}>{state.label}</Badge>
        {view.mode === "simulated" && (
          <>
            {" "}
            <Badge tone="warning">Simulado</Badge>
          </>
        )}
      </p>
      {state.message && <p role="status">{state.message}</p>}
      {view.reason === "CONSENT_REQUIRED" && (
        <p>
          <Link to="/asegurado/privacidad">
            Ir al Centro de Privacidad para autorizar
          </Link>
        </p>
      )}
      {showData && children && children(view.data as T)}
      {!showData && fallback}
      {showData && (originNote || view.mode) && (
        <p className="ds-note">
          {originNote ?? (view.mode ? ORIGIN_NOTES[view.mode] : null)}
        </p>
      )}
      {showData && view.generatedAt && (
        <p className="ds-note">
          Preparado el {formatDateTime(view.generatedAt).replace(/\.$/, "")}.
        </p>
      )}
      {showData && disclaimer && <p className="ds-note">{disclaimer}</p>}
    </section>
  );
}
