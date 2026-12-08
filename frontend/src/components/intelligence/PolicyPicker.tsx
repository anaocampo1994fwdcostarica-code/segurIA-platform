import { Link } from "react-router-dom";
import { Card } from "../design-system";
import type { PolicySelection } from "../../hooks/usePolicySelection";
import LoadState from "./LoadState";
import VersionSelect from "./VersionSelect";
import { POLICY_TYPES } from "./labels";

export default function PolicyPicker({
  selection,
}: {
  selection: PolicySelection;
}) {
  const { policies, error } = selection;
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
      <Card>
        <p>
          Aún no tiene pólizas registradas.{" "}
          <Link to="/asegurado/polizas">Registre una póliza</Link> para
          consultarla.
        </p>
      </Card>
    );
  return (
    <div className="insurance-form">
      <div className="ds-field">
        <label htmlFor="ai-policy">Póliza</label>
        <select
          id="ai-policy"
          className="ds-input"
          value={selection.policyId}
          onChange={(event) => selection.selectPolicy(event.target.value)}
        >
          {policies.map((policy) => (
            <option key={policy.id} value={policy.id}>
              {POLICY_TYPES[policy.policyType]} · {policy.policyNumberMasked}
            </option>
          ))}
        </select>
      </div>
      <VersionSelect selection={selection} />
    </div>
  );
}
