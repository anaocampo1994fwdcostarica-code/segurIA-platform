// Datos clave de la póliza: solo reordena las cláusulas extraídas. No calcula ni infiere nada.
import { Alert, Badge, Card } from "../design-system";
import type { Analysis, Clause } from "../../services/intelligenceService";
import { formatMoney } from "../../utils/format";

const isCoinsurance = (clause: Clause) =>
  /coaseguro/i.test(`${clause.title} ${clause.quote}`);

function groups(clauses: Clause[]) {
  const of = (type: Clause["clauseType"]) =>
    clauses.filter((clause) => clause.clauseType === type);
  // Una cláusula que menciona ambos conceptos aparece en los dos apartados.
  const copays = of("copay").filter(
    (clause) =>
      !isCoinsurance(clause) ||
      /copago/i.test(`${clause.title} ${clause.quote}`),
  );
  return [
    { title: "Beneficios", items: of("coverage") },
    // Sin montos: una cifra aquí sería un tope o pertenecería a un copago; se lee en la cita.
    {
      title: "Coaseguro",
      items: of("copay")
        .filter(isCoinsurance)
        .map((clause) => ({ ...clause, amount: null })),
    },
    // El copago no es un apartado fijo: solo aparece si el documento lo trae.
    ...(copays.length > 0 ? [{ title: "Copago", items: copays }] : []),
    { title: "Deducible", items: of("deductible") },
    {
      title: "Límites y disponible",
      items: of("limit"),
      note: "El límite es el tope escrito en el documento; no indica cuánto le queda disponible.",
    },
    { title: "Exclusiones", items: of("exclusion") },
  ];
}

export default function KeyPolicyData({ analysis }: { analysis: Analysis }) {
  const { status, clauses, mode, processing } = analysis;
  if (status !== "needs_review" && status !== "succeeded") return null;
  // Sin constancia de lectura completa no se puede afirmar que falte en todo el documento.
  const empty =
    processing?.coverageStatus === "complete"
      ? "No encontrado en el documento"
      : "No encontrado en las páginas leídas";

  return (
    <Card aria-labelledby="key-data-title">
      <h2 id="key-data-title">Datos clave de su póliza</h2>
      {mode === "simulated" && (
        <Alert tone="warning">
          El simulador solo reconoce líneas con encabezados de prueba: un dato
          no encontrado no significa que su póliza no lo tenga.
        </Alert>
      )}
      <p className="ds-note">
        «No encontrado» se refiere a lo que identificó el análisis; verifíquelo
        en su póliza.
      </p>
      <div className="key-data">
        {groups(clauses).map(({ title, items, note }) => (
          <div key={title} className="key-data__group">
            <h3>{title}</h3>
            {note && <p className="ds-note">{note}</p>}
            {items.length === 0 ? (
              <p className="key-data__empty">{empty}</p>
            ) : (
              <ul className="ai-list">
                {items.map((clause) => (
                  <li key={clause.id}>
                    <strong>{clause.title}</strong>
                    {!clause.confirmed && (
                      <Badge tone="warning">Sin confirmar</Badge>
                    )}
                    <blockquote>{clause.quote}</blockquote>
                    {clause.amount !== null && (
                      <p>
                        Monto: {formatMoney(clause.amount, clause.currency)}
                      </p>
                    )}
                    <p className="ds-note">Página {clause.pageNumber}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}
