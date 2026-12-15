// Textos y valores derivados de un beneficio para mostrarlos; no calcula nada nuevo.
import type { BenefitCoverage } from "../../services/intelligenceService";

export const NOT_IN_DOCUMENT = "No consta en el documento";

export function coverageView(coverage: BenefitCoverage | null) {
  if (!coverage)
    return { value: "No consta", compact: true, notes: [] as string[] };
  if (coverage.kind === "no_coinsurance" || coverage.kind === "no_cost")
    return {
      value: coverage.kind === "no_cost" ? "Sin costo" : "Sin coaseguro",
      compact: true,
      notes: coverage.label ? [coverage.label] : [],
    };
  const notes: string[] = [];
  if (coverage.label) notes.push(coverage.label);
  if (
    coverage.kind === "policy_coinsurance" &&
    coverage.outOfNetworkPercent != null
  )
    notes.push(
      `${coverage.percent} % en la red · ${coverage.outOfNetworkPercent} % fuera de la red`,
    );
  return { value: `${coverage.percent} %`, compact: false, notes };
}
