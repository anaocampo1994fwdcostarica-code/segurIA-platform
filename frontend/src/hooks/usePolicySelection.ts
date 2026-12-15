// Selección de póliza y versión propias (las pólizas salen del servicio de M02).
import { useCallback, useState } from "react";
import * as insurance from "../services/insuranceService";
import { useResource } from "./useResource";

export function usePolicySelection(
  initialPolicyId = "",
  initialVersionId = "",
  /** Con `false` no se consulta ninguna póliza. */
  enabled = true,
) {
  const [chosenPolicy, setPolicyId] = useState(initialPolicyId);
  const [chosenVersion, setVersionId] = useState(initialVersionId);
  const list = useResource(
    enabled ? insurance.listPolicies : null,
    "No pudimos cargar sus pólizas.",
  );
  const policies = list.data?.policies ?? null;
  const policyId =
    policies?.find((item) => item.id === chosenPolicy)?.id ??
    policies?.[0]?.id ??
    "";

  const loadDetail = useCallback(
    (token: string) => insurance.getPolicy(policyId, token),
    [policyId],
  );
  const detail = useResource(
    policyId ? loadDetail : null,
    "No pudimos cargar la póliza seleccionada.",
  );
  const versions = detail.data?.policy.versions ?? [];
  const version =
    versions.find((item) => item.id === chosenVersion) ??
    versions.find((item) => item.status === "active") ??
    versions[0];

  return {
    policies,
    versions,
    policyId,
    versionId: version?.id ?? "",
    explicitPolicy: Boolean(chosenPolicy),
    error: list.error ?? detail.error,
    reload: () => void (list.error ? list.reload() : detail.reload()),
    selectPolicy(id: string) {
      setPolicyId(id);
      setVersionId("");
    },
    selectVersion: setVersionId,
  };
}

export type PolicySelection = ReturnType<typeof usePolicySelection>;
