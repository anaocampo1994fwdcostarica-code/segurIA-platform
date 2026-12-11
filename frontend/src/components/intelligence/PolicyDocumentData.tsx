// Datos de la portada de la póliza, tal como figuran en el documento y con su página.
import { Card } from "../design-system";
import type { DocumentData } from "../../services/intelligenceService";
import { keepAmounts } from "../../utils/format";

const FIELDS: Array<[keyof DocumentData, string]> = [
  ["insurer", "Aseguradora"],
  ["product", "Producto"],
  ["policyNumber", "Número de póliza"],
  ["validity", "Vigencia"],
];

export default function PolicyDocumentData({
  data,
  empty,
}: {
  /** `null`: no se pudo leer el PDF, que no es lo mismo que no encontrar el dato. */
  data: DocumentData | null | undefined;
  empty: string;
}) {
  const missing = data === null ? "No se pudo leer el documento" : empty;
  return (
    <Card aria-labelledby="report-data-title">
      <h2 id="report-data-title">Datos de la póliza</h2>
      <dl className="report-facts">
        {FIELDS.map(([field, label]) => {
          const fact = data?.[field];
          return (
            <div key={field}>
              <dt>{label}</dt>
              <dd>
                {fact ? (
                  <>
                    <strong>{keepAmounts(fact.value)}</strong>
                    <span className="ds-note">Página {fact.pageNumber}</span>
                  </>
                ) : (
                  <span className="key-data__empty">{missing}</span>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </Card>
  );
}
