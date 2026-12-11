import { keepAmounts } from "../../utils/format";

// Página de un dato y su cita textual, plegada para no repetir el texto a la vista.
export default function QuoteDetails({
  pageNumber,
  quote,
  context,
}: {
  pageNumber: number;
  quote: string;
  /** Distingue cada control para quien usa lector de pantalla. */
  context: string;
}) {
  return (
    <details className="quote-details">
      <summary>
        <span>Página {pageNumber}</span> · Ver cita
        <span className="a11y-sr-only">: {context}</span>
      </summary>
      <blockquote>{keepAmounts(quote)}</blockquote>
    </details>
  );
}
