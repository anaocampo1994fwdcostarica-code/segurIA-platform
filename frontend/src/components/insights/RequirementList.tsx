// Requisitos de un trámite frente a sus archivos. Nunca afirma que un documento baste.
import type { RequirementStatus } from "../../types/insights";
import Source from "../preanalysis/Source";

const STATUS: Record<RequirementStatus["status"], string> = {
  linked: "Vinculado al trámite",
  possible_on_file: "Posiblemente en el expediente",
  missing: "Falta",
};
/** El servidor puede añadir la categoría interna detrás de la extensión. */
const fileName = (value: string) =>
  value.replace(/(\.(?:pdf|jpe?g|png))\s.*$/i, "$1");

export default function RequirementList({
  requirements,
  missingCount,
  note,
}: {
  requirements: RequirementStatus[];
  missingCount: number;
  note: string | null;
}) {
  return (
    <>
      {note && <p>{note}</p>}
      {missingCount > 0 && <p>Requisitos sin archivo: {missingCount}.</p>}
      {requirements.length > 0 && (
        <ul aria-label="Requisitos del trámite">
          {requirements.map((item, index) => (
            <li key={index}>
              <strong>{item.title}</strong> · {STATUS[item.status]}
              {item.files.length > 0 &&
                `: ${item.files.map((file) => fileName(file.filename)).join(", ")}`}
              <Source items={[item]} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
