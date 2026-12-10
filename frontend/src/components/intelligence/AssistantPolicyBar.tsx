// Selector compacto de póliza y versión para la cabecera del chat.
import { Link } from "react-router-dom";
import type { PolicySelection } from "../../hooks/usePolicySelection";
import { formatDate } from "../../utils/format";
import LoadState from "./LoadState";
import { POLICY_TYPES } from "./labels";

export default function AssistantPolicyBar({
  selection,
  hint,
}: {
  selection: PolicySelection;
  /** Aclaración visible cuando hay una conversación abierta. */
  hint?: string;
}) {
  const { policies, error, versions } = selection;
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
      <p className="assistant-muted">
        Aún no tiene pólizas registradas.{" "}
        <Link to="/asegurado/polizas">Registre una póliza</Link> para
        consultarla.
      </p>
    );
  return (
    <div className="assistant-policy">
      <div className="assistant-policy__field">
        <label htmlFor="ai-policy">Póliza</label>
        <select
          id="ai-policy"
          className="ds-input"
          value={selection.policyId}
          aria-describedby={hint ? "ai-policy-hint" : undefined}
          onChange={(event) => selection.selectPolicy(event.target.value)}
        >
          {policies.map((policy) => (
            <option key={policy.id} value={policy.id}>
              {POLICY_TYPES[policy.policyType]} · {policy.policyNumberMasked}
            </option>
          ))}
        </select>
      </div>
      <div className="assistant-policy__field">
        <label htmlFor="ai-version">Versión del documento</label>
        <select
          id="ai-version"
          className="ds-input"
          value={selection.versionId}
          aria-describedby={hint ? "ai-policy-hint" : undefined}
          onChange={(event) => selection.selectVersion(event.target.value)}
        >
          {versions.map((version) => (
            <option key={version.id} value={version.id}>
              Versión {version.versionNumber} · desde{" "}
              {version.effectiveFrom
                ? formatDate(version.effectiveFrom)
                : "Sin fecha confirmada"}
            </option>
          ))}
        </select>
      </div>
      {hint && (
        <p id="ai-policy-hint" className="assistant-muted">
          {hint}
        </p>
      )}
    </div>
  );
}
