import { Link } from "react-router-dom";
import { useResource } from "../../hooks/useResource";
import { listPolicies } from "../../services/insuranceService";
import { formatDate } from "../../utils/format";

/**
 * Los PDF de las pólizas del titular, solo para consulta. Siguen siendo `individual_policy`:
 * no se mezclan con la biblioteca (que solo guarda personal_private) ni se pueden editar,
 * consolidar o borrar desde aquí; se abren en el análisis de la póliza.
 */
export default function PolicyDocumentsList() {
  const { data } = useResource(listPolicies, "No pudimos cargar sus pólizas.");
  const rows = (data?.policies ?? []).filter(
    (policy) => policy.currentVersion?.document,
  );
  // Si la consulta falla o no hay pólizas, la biblioteca sigue funcionando sin esta sección.
  if (rows.length === 0) return null;
  return (
    <section className="dl-card" aria-labelledby="dl-policies-title">
      <h2 id="dl-policies-title">Mis pólizas</h2>
      <p>Solo consulta. Para analizarlas, abra la póliza.</p>
      <ul>
        {rows.map((policy) => {
          const version = policy.currentVersion;
          return (
            <li key={policy.id}>
              <Link
                to={`/asegurado/polizas/${policy.id}/analisis?versionId=${encodeURIComponent(version?.id ?? "")}`}
              >
                {policy.insurerName ?? "Póliza"} · {version?.document.filename}
              </Link>{" "}
              <small>
                Agregada el {formatDate(version?.document.createdAt ?? "")}
              </small>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
