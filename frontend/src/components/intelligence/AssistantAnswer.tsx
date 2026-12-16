// Cuerpo de una respuesta del Asistente: lo importante primero (texto y cálculo), las fuentes
// en chips y los detalles técnicos plegados en «Cómo se obtuvo esta respuesta».
import { Link } from "react-router-dom";
import { Alert } from "../design-system";
import type {
  ChatReply,
  CitedStatement,
  PointBasis,
  Target,
} from "../../services/intelligenceService";
import ActivityLog from "./ActivityLog";
import Citations from "./Citations";
import CostBreakdown from "./CostBreakdown";
import RichText from "./RichText";
import SourceChips from "./SourceChips";
import { uniqueCitations } from "./citationSources";
import { originLabel } from "./assistantLabels";
import { formatMoney } from "../../utils/format";

/** En este orden se muestran los grupos: de lo más respaldado a lo estimado. */
const BASIS_TITLES: Record<PointBasis, string> = {
  contract_confirmed: "Confirmado en su póliza",
  contract_pending: "Identificado en su PDF, pendiente de confirmar",
  institutional: "Información de la institución",
  personal: "Sus registros",
  estimate: "Estimación",
};

function Points({
  title,
  points,
}: {
  title: string;
  points: CitedStatement[];
}) {
  if (points.length === 0) return null;
  return (
    <section className="assistant-block">
      <h3>{title}</h3>
      <ul>
        {points.map((point, index) => (
          <li key={index}>
            <RichText text={point.statement} />
            <SourceChips citations={point.citations} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Notes({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <section className="assistant-block assistant-block--note">
      <h3>{title}</h3>
      <ul>
        {items.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
    </section>
  );
}

export default function AssistantAnswer({
  answer,
  target,
}: {
  answer: ChatReply;
  target?: Target;
}) {
  const { points, notFound } = answer.result;
  const { clarification, calculation, scenario } = answer;
  // Solo rutas internas: una dirección externa no se enlaza.
  const related = answer.module?.path.match(/^\/(?!\/)/)
    ? answer.module
    : undefined;
  const local = Boolean(answer.kind);
  const lead = answer.text !== clarification ? answer.text : undefined;
  // Ningún aviso se repite: ni entre sí ni con lo que ya se ve en otra parte.
  const shown = [clarification, lead, local ? undefined : answer.disclaimer];
  const unique = (items: string[]) =>
    [...new Set(items)].filter((item) => !shown.includes(item));
  const needsConfirmation = unique(answer.result.needsConfirmation);
  // Sin `basis` (modelo e historial antiguo) se separa según el tipo de cita.
  const unlabeled = points.filter((point) => !point.basis);
  const fromPolicy = unlabeled.filter((point) =>
    point.citations.some((citation) => citation.type === "clause"),
  );
  const general = unlabeled.filter((point) => !fromPolicy.includes(point));
  const citations = uniqueCitations(points.flatMap((p) => p.citations));
  const empty =
    !local &&
    !answer.text &&
    !clarification &&
    !calculation &&
    points.length === 0 &&
    answer.status !== "provider_error" &&
    answer.status !== "blocked_by_validator";

  return (
    <div className="assistant-answer">
      {answer.emergency && (
        <Alert
          tone={answer.emergency.urgent ? "error" : "warning"}
          title={`Emergencias: llame al ${answer.emergency.number}`}
        >
          Si hay heridos o peligro inmediato, no espere.
        </Alert>
      )}
      {lead && <RichText text={lead} />}
      {answer.status === "provider_error" && (
        <Alert tone="warning" title="Proveedor no disponible">
          No se pudo generar la explicación con IA.
          {calculation &&
            " Los datos mostrados están completos: los calculó SegurIA."}
        </Alert>
      )}
      {answer.status === "blocked_by_validator" && (
        <Alert tone="warning">
          La respuesta se descartó porque no superó la validación.
        </Alert>
      )}
      {clarification && (
        <div className="assistant-block assistant-block--clarify" role="note">
          <h3>Necesito un dato más</h3>
          <p>{clarification}</p>
          <p className="assistant-muted">
            Incluya ese detalle en su próxima consulta.
          </p>
        </div>
      )}
      {empty && (
        <p>
          No hay información suficiente para responder con respaldo en su
          póliza.
        </p>
      )}
      {calculation && (
        <section className="assistant-block">
          <h3>Estimación de costo</h3>
          <p className="assistant-calculated">
            <span className="assistant-badge assistant-badge--calc">
              Calculado por SegurIA
            </span>
          </p>
          {scenario && (
            <p>
              Valores usados: gasto{" "}
              {formatMoney(scenario.amount, scenario.currency)}, deducible{" "}
              {formatMoney(scenario.deductible, scenario.currency)}, copago{" "}
              {scenario.copayPercent} % más{" "}
              {formatMoney(scenario.copayFixed, scenario.currency)}. Verifique
              que sean los correctos.
            </p>
          )}
          <CostBreakdown calculation={calculation} />
        </section>
      )}
      {Object.entries(BASIS_TITLES).map(([basis, title]) => (
        <Points
          key={basis}
          title={title}
          points={points.filter((point) => point.basis === basis)}
        />
      ))}
      <Points title="Encontrado en su póliza" points={fromPolicy} />
      <Points
        title="Información general (no es parte de su póliza)"
        points={general}
      />
      <Notes title="No encontrado" items={unique(notFound)} />
      <Notes title="Confirme con su aseguradora" items={needsConfirmation} />
      {citations.length > 0 && (
        <details className="assistant-quotes">
          <summary>Ver citas textuales ({citations.length})</summary>
          <Citations citations={citations} target={target} />
        </details>
      )}
      {answer.links && answer.links.length > 0 && (
        <ul className="assistant-links">
          {answer.links
            .filter((link) => /^\/(?!\/)/.test(link.path))
            .map((link) => (
              <li key={link.path}>
                <Link to={link.path}>{link.label}</Link>
              </li>
            ))}
        </ul>
      )}
      {related && (
        <p>
          <Link to={related.path}>Ir a {related.label}</Link>
        </p>
      )}
      <p className="assistant-origin">
        <span className="assistant-badge">{originLabel(answer)}</span>
      </p>
      {!local && (
        <ActivityLog
          activity={answer.activity}
          mode={answer.mode}
          status={answer.status}
          stopReason={answer.stopReason}
          citations={points.flatMap((point) => point.citations)}
        />
      )}
      {!local && <p className="assistant-muted">{answer.disclaimer}</p>}
    </div>
  );
}
