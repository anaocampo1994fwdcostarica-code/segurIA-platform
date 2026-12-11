// Resumen redactado por el modelo, ordenado en cuatro preguntas. Solo muestra lo que envía el
// servidor; sin modelo se usa `SimpleSummary`.
import { Card } from "../design-system";
import type {
  Analysis,
  SummaryItem,
  SummaryTopic,
} from "../../services/intelligenceService";
import { keepAmounts } from "../../utils/format";
import { notFoundText } from "./labels";
import QuoteDetails from "./QuoteDetails";

const QUESTIONS: Array<{ topic: SummaryTopic; title: string; note?: string }> =
  [
    { topic: "covers", title: "¿Qué cubre?" },
    { topic: "you_pay", title: "¿Cuánto paga usted?" },
    {
      topic: "available",
      title: "¿Cuánto queda disponible?",
      note: "El documento indica topes. Lo disponible depende de lo que ya se haya pagado, y eso no consta en el documento.",
    },
    { topic: "how_to_use", title: "¿Qué debe hacer para usarla?" },
  ];

function Points({ items }: { items: SummaryItem[] }) {
  return (
    <ul className="key-data__list">
      {items.map((item, index) => (
        <li key={index}>
          <p>{keepAmounts(item.statement)}</p>
          {item.sources?.length ? (
            item.sources.map((source, position) => (
              <QuoteDetails
                key={position}
                pageNumber={source.pageNumber}
                quote={source.quote}
                context={item.statement}
              />
            ))
          ) : (
            <p className="ds-note">
              {item.pages.map((page) => `Página ${page}`).join(" · ")}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

export default function PlainSummary({ analysis }: { analysis: Analysis }) {
  const { summary, mode, processing } = analysis;
  if (summary.length === 0) return null;

  // Análisis antiguos: sin tema no se pueden repartir entre las preguntas.
  if (!summary.some((item) => item.topic))
    return (
      <Card aria-labelledby="analysis-summary-title">
        <h2 id="analysis-summary-title">Resumen</h2>
        <ul>
          {summary.map((item, index) => (
            <li key={index}>
              {keepAmounts(item.statement)}{" "}
              <span className="ds-note">
                (páginas: {item.pages.join(", ")})
              </span>
            </li>
          ))}
        </ul>
      </Card>
    );

  const others = summary.filter((item) => !item.topic);

  return (
    <Card aria-labelledby="analysis-summary-title">
      <h2 id="analysis-summary-title">En palabras sencillas</h2>
      {mode === "live" && (
        <p className="ds-note">
          Texto redactado con IA: revíselo contra las citas.
        </p>
      )}
      <div className="key-data">
        {QUESTIONS.map(({ topic, title, note }) => {
          const items = summary.filter((item) => item.topic === topic);
          return (
            <div key={topic} className="key-data__group">
              <h3>{title}</h3>
              {note && <p className="ds-note">{note}</p>}
              {items.length > 0 ? (
                <Points items={items} />
              ) : (
                <p className="key-data__empty">{notFoundText(processing)}</p>
              )}
            </div>
          );
        })}
        {others.length > 0 && (
          <div className="key-data__group">
            <h3>Otros puntos</h3>
            <Points items={others} />
          </div>
        )}
      </div>
    </Card>
  );
}
