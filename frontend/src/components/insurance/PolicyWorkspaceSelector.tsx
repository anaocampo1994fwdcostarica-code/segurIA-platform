import { Link } from "react-router-dom";
import type { PolicySelection } from "../../hooks/usePolicySelection";
import { POLICY_TYPES } from "../intelligence/labels";
import LoadState from "../intelligence/LoadState";
import VersionSelect from "../intelligence/VersionSelect";
import EmptyState from "../dashboard/EmptyState";

export default function PolicyWorkspaceSelector({
  selection,
}: {
  selection: PolicySelection;
}) {
  const { policies, policyId, versions, versionId, error } = selection;
  if (error || !policies)
    return (
      <LoadState
        error={error}
        label="Cargando sus pólizas"
        onRetry={selection.reload}
      />
    );
  if (policies.length === 0)
    return (
      <EmptyState
        icon="policy"
        message="Aún no hay pólizas registradas para consultar."
      >
        <Link to="/asegurado/polizas">Registrar una póliza</Link>
      </EmptyState>
    );
  return (
    <div className="assistant-policy">
      <div className="assistant-policy__field">
        <label htmlFor="workspace-policy">Póliza</label>
        <select
          id="workspace-policy"
          className="ds-input"
          value={policyId}
          onChange={(event) => selection.selectPolicy(event.target.value)}
        >
          {policies.map((policy) => (
            <option key={policy.id} value={policy.id}>
              {POLICY_TYPES[policy.policyType] ?? policy.policyType} ·{" "}
              {policy.policyNumberMasked}
            </option>
          ))}
        </select>
      </div>
      {versions.length > 0 && versionId && (
        <VersionSelect selection={selection} />
      )}
    </div>
  );
}
