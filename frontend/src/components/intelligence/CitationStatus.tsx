// Resultado de la comprobación automática de una cita; se distingue por texto e icono.
import type { Clause } from "../../services/intelligenceService";
import { isVerified } from "./clauseGroups";

export default function CitationStatus({ clause }: { clause: Clause }) {
  const verified = isVerified(clause);
  return (
    <p
      className={`clause-card__status clause-card__status--${verified ? "ok" : "warning"}`}
    >
      <span className="clause-card__icon" aria-hidden="true">
        {verified ? "✓" : "!"}
      </span>
      <span>
        {verified
          ? `Cita verificada · página ${clause.pageNumber}`
          : `No pudimos verificar esta cita contra el texto · página ${clause.pageNumber}. Compárela con su PDF.`}
      </span>
    </p>
  );
}
