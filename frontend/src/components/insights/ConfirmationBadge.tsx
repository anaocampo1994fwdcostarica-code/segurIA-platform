// Rótulo de un dato leído de la póliza: confirmado por el titular o todavía pendiente.
import { Badge } from "../design-system";
import type { Confirmation } from "../../types/insights";

export default function ConfirmationBadge({
  value,
}: {
  value: Confirmation | undefined;
}) {
  if (!value) return null;
  return value === "confirmed" ? (
    <Badge tone="success">Confirmado en su póliza</Badge>
  ) : (
    <Badge tone="warning">Identificado en su PDF, pendiente de confirmar</Badge>
  );
}
