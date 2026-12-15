import { claimStatusLabel, claimStatusTone } from "./claimLabels";

/** Estado del reembolso: el texto siempre acompaña al color. */
export default function ClaimStatusChip({ status }: { status: string }) {
  return (
    <span className={`claims-chip claims-chip--${claimStatusTone(status)}`}>
      {claimStatusLabel(status)}
    </span>
  );
}
