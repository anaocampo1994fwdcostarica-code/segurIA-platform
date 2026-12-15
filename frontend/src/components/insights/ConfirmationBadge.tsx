// Rótulo de un dato leído de la póliza: confirmado por el titular o todavía pendiente.
import { StatusBadge } from "../design-system";
import type { Confirmation } from "../../types/insights";

export default function ConfirmationBadge({
  value,
}: {
  value: Confirmation | undefined;
}) {
  if (!value) return null;
  return value === "confirmed" ? (
    <StatusBadge tone="success">Confirmado en su póliza</StatusBadge>
  ) : (
    <StatusBadge tone="warning">
      Identificado en su PDF, pendiente de confirmar
    </StatusBadge>
  );
}
