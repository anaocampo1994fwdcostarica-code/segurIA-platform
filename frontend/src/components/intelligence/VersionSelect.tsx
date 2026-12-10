import type { PolicySelection } from "../../hooks/usePolicySelection";
import { formatDate } from "../../utils/format";

export default function VersionSelect({
  selection,
}: {
  selection: PolicySelection;
}) {
  return (
    <div className="ds-field">
      <label htmlFor="ai-version">Versión del documento</label>
      <select
        id="ai-version"
        className="ds-input"
        value={selection.versionId}
        onChange={(event) => selection.selectVersion(event.target.value)}
      >
        {selection.versions.map((version) => (
          <option key={version.id} value={version.id}>
            Versión {version.versionNumber} · desde{" "}
            {version.effectiveFrom
              ? formatDate(version.effectiveFrom)
              : "Sin fecha confirmada"}
          </option>
        ))}
      </select>
    </div>
  );
}
