import ConsentGate from "../../components/intelligence/ConsentGate";
import { useSearchParams } from "react-router-dom";
import CostEstimate from "../../components/insights/CostEstimate";
import PolicyWorkspaceSelector from "../../components/insurance/PolicyWorkspaceSelector";
import { usePolicySelection } from "../../hooks/usePolicySelection";

export default function CostEstimatePage() {
  const [params] = useSearchParams();
  const selection = usePolicySelection(params.get("policyId") ?? "", params.get("versionId") ?? "");
  return (
    <div className="insurance-page phase-page">
      <p className="private-portal__eyebrow">Mis seguros</p>
      <h1>Estimar costos</h1>
      <p>
        El cálculo usa los parámetros confirmados de su póliza. Si falta un
        deducible, copago o límite, el resultado lo señalará para revisión.
      </p>
      <PolicyWorkspaceSelector selection={selection} />
      {selection.policyId && selection.versionId && (
        <ConsentGate>
          {(granted) =>
            granted ? (
              <CostEstimate
                key={`${selection.policyId}-${selection.versionId}`}
                target={{
                  policyId: selection.policyId,
                  versionId: selection.versionId,
                }}
              />
            ) : null
          }
        </ConsentGate>
      )}
    </div>
  );
}
