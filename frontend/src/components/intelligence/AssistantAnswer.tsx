// Cuerpo de una respuesta del Asistente: lo importante primero (texto y cálculo), las fuentes
// en chips y los detalles técnicos plegados en «Cómo se obtuvo esta respuesta».
import { Alert } from "../design-system";
import type {
  ChatReply,
  CitedStatement,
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
  const needsConfirmation = answer.result.needsConfirmation.filter(
    (item) => item !== clarification,
  );
  const fromPolicy = points.filter((point) =>
    point.citations.some((citation) => citation.type === "clause"),
  );
  const general = points.filter((point) => !fromPolicy.includes(point));
  const citations = uniqueCitations(points.flatMap((p) => p.citations));
  const local = Boolean(answer.kind);
  const empty =
    !local &&
    !clarification &&
    !calculation &&
    points.length === 0 &&
    answer.status !== "provider_error" &&
    answer.status !== "blocked_by_validator";

  return (
    <div className="assistant-answer">
      {answer.kind && answer.text && <RichText text={answer.text} />}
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
      <Points title="Encontrado en su póliza" points={fromPolicy} />
      <Points
        title="Información general (no es parte de su póliza)"
        points={general}
      />
      <Notes title="No encontrado" items={notFound} />
      <Notes title="Confirme con su aseguradora" items={needsConfirmation} />
      {citations.length > 0 && (
        <details className="assistant-quotes">
          <summary>Ver citas textuales ({citations.length})</summary>
          <Citations citations={citations} target={target} />
        </details>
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
