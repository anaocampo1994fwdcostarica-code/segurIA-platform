// Tabla de beneficios. En pantallas estrechas cada fila se apila como una tarjeta (CSS); los
// roles explícitos conservan la semántica de tabla aunque cambie su disposición.
import { useId, useState } from "react";
import { Button } from "../design-system";
import type { Target } from "../../services/intelligenceService";
import { keepAmounts } from "../../utils/format";
import {
  benefitCells,
  NOT_INDICATED,
  tableRow,
  type GeneralPolicyTerms,
} from "./benefitRows";
import CitationStatus from "./CitationStatus";
import type { NumberedClause } from "./ClauseCard";
import PageVerifier from "./PageVerifier";

const COLUMNS = [
  "Beneficio",
  "Límite",
  "Coaseguro o copago",
  "Deducible",
  "Condiciones",
  "Página",
];

function Cell({ label, lines }: { label: string; lines: string[] }) {
  return (
    <td role="cell" data-label={label}>
      {lines.length ? (
        lines.map((line, index) => <p key={index}>{keepAmounts(line)}</p>)
      ) : (
        <p className="benefits-table__missing">{NOT_INDICATED}</p>
      )}
    </td>
  );
}

function BenefitRow({
  clause,
  target,
  generalTerms,
}: {
  clause: NumberedClause;
  target: Target;
  generalTerms: GeneralPolicyTerms;
}) {
  const [open, setOpen] = useState(false);
  const detailId = useId();
  const row = tableRow(clause);
  if (!row) return null;
  const cells = benefitCells(row, generalTerms);
  return (
    <>
      <tr role="row" className="benefits-table__row">
        <th role="rowheader" scope="row">
          {keepAmounts(row.name)}
        </th>
        <Cell label="Límite" lines={cells.limit} />
        <Cell label="Coaseguro o copago" lines={cells.share} />
        <Cell label="Deducible" lines={cells.deductible} />
        <Cell label="Condiciones" lines={cells.conditions} />
        <td role="cell" data-label="Página">
          <CitationStatus clause={clause} />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={open}
            aria-controls={open ? detailId : undefined}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? "Ocultar cita" : "Ver cita"}
            <span className="a11y-sr-only">: {row.name}</span>
          </Button>
        </td>
      </tr>
      {open && (
        <tr role="row" id={detailId} className="benefits-table__detail">
          <td role="cell" colSpan={COLUMNS.length}>
            <blockquote>{keepAmounts(clause.quote)}</blockquote>
            {clause.sectionRef && <p>Sección: {clause.sectionRef}</p>}
            <PageVerifier
              target={target}
              pageNumber={clause.pageNumber}
              quote={clause.quote}
              context={row.name}
            />
          </td>
        </tr>
      )}
    </>
  );
}

export default function BenefitsTable({
  clauses,
  target,
  generalTerms,
}: {
  /** Solo cláusulas cuya fila tiene encabezados (`tableRow`). */
  clauses: NumberedClause[];
  target: Target;
  generalTerms: GeneralPolicyTerms;
}) {
  return (
    <div className="benefits-table">
      <table role="table">
        <caption>Beneficios, límites y condiciones según su póliza</caption>
        <thead role="rowgroup">
          <tr role="row">
            {COLUMNS.map((column) => (
              <th key={column} role="columnheader" scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {clauses.map((clause) => (
            <BenefitRow
              key={clause.id}
              clause={clause}
              target={target}
              generalTerms={generalTerms}
            />
          ))}
        </tbody>
      </table>
      <p className="ds-note">
        «{NOT_INDICATED}» no significa que no se aplique: revise también el
        deducible, el coaseguro y los copagos generales.
      </p>
    </div>
  );
}
