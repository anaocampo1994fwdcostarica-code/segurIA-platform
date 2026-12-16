import type { PolicySummary } from "../../services/insuranceService";

/** Una póliza cuya versión vigente ya está confirmada: la que el titular viene a consultar. */
export const isConfirmed = (policy: PolicySummary) =>
  policy.currentVersion?.status === "active";
