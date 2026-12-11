import { Link, useSearchParams } from "react-router-dom";
import { Card } from "../../components/design-system";
import PolicyWorkspaceSelector from "../../components/insurance/PolicyWorkspaceSelector";
import { usePolicySelection } from "../../hooks/usePolicySelection";

export default function PreAnalysisPage() {
  const [params] = useSearchParams();
  const selection = usePolicySelection(params.get("policyId") ?? "", params.get("versionId") ?? "");
  return (
    <div className="insurance-page phase-page">
      <p className="private-portal__eyebrow">Mis trámites</p>
      <h1>Preanálisis</h1>
      <p>
        Revise condiciones y requisitos de una póliza antes de preparar un
        reembolso. El análisis es orientativo y no aprueba ni rechaza reclamos.
      </p>
      <PolicyWorkspaceSelector selection={selection} />
      {selection.policyId && selection.versionId && (
        <Card>
          <p>
            El análisis consulta las coberturas, exclusiones y requisitos de la
            versión seleccionada cuando usted lo solicita.
          </p>
          <Link
            className="ds-button ds-button--primary"
            to={`/asegurado/polizas/${selection.policyId}/analisis?versionId=${encodeURIComponent(selection.versionId)}`}
          >
            Abrir preanálisis de esta póliza
          </Link>
        </Card>
      )}
    </div>
  );
}
