// Dice exactamente qué dato falta, por qué importa y qué puede hacer la persona.
import { Link } from "react-router-dom";
import type { CostMissing } from "../../services/costService";

export default function MissingInfo({
  missing,
  policyId,
  versionId,
  analysisConfirmed,
  onEnter,
}: {
  missing: CostMissing[];
  policyId: string;
  versionId: string;
  analysisConfirmed: boolean;
  onEnter: () => void;
}) {
  if (missing.length === 0) return null;
  const analysis = `/asegurado/polizas/${policyId}/analisis?versionId=${encodeURIComponent(versionId)}`;
  return (
    <section
      className="cost-missing"
      role="status"
      aria-labelledby="cost-missing-title"
    >
      <h2 id="cost-missing-title">Para estimar este gasto falta información</h2>
      <ul>
        {missing.map((item) => (
          <li key={item.key}>
            <strong>{item.title}</strong>
            <p>{item.why}</p>
            <p className="cost-fine">
              {item.state === "not_in_document" &&
                "No aparece en el documento de su póliza."}
              {!analysisConfirmed &&
                " Los datos se leyeron directamente del PDF; confirmar el análisis es opcional."}
            </p>
          </li>
        ))}
      </ul>
      <p>Qué puede hacer:</p>
      <div className="cost-missing__actions">
        {missing.some((item) => item.userCanEnter) && (
          <button type="button" onClick={onEnter}>
            Ingresar el dato yo mismo
          </button>
        )}
        <Link to={analysis}>Revisar en Analizar mi póliza</Link>
        <Link
          to={`/asegurado/beneficios?policyId=${encodeURIComponent(policyId)}&versionId=${encodeURIComponent(versionId)}`}
        >
          Ver Mis beneficios
        </Link>
      </div>
    </section>
  );
}
