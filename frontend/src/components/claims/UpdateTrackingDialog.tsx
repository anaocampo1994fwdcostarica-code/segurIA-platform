import { useState, type FormEvent } from "react";
import { Alert, Button, FormField } from "../design-system";
import * as claims from "../../services/claimsService";
import { formatMoney } from "../../utils/format";
import ClaimDialog from "./ClaimDialog";
import { SelectField, TextAreaField } from "./ClaimField";
import { claimStatusLabel } from "./claimLabels";
import { TRACKING_TRANSITIONS, parseAmount, toCents } from "./claimRules";
import { useClaimMutation } from "./useClaimMutation";

/** Registra lo que su aseguradora le comunicó: nuevo estado, número de seguimiento o monto aprobado. */
export default function UpdateTrackingDialog({
  claim,
  onClose,
  onSaved,
}: {
  claim: claims.ClaimTracking;
  onClose: () => void;
  onSaved: (claim: claims.ClaimTracking) => void;
}) {
  const mutation = useClaimMutation();
  const options = TRACKING_TRANSITIONS[claim.status];
  const [status, setStatus] = useState("");
  const [tracking, setTracking] = useState(claim.trackingNumber ?? "");
  const [approved, setApproved] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<{
    status?: string;
    approved?: string;
    form?: string;
  }>({});
  const approving = status === "approved";
  // Con un monto ya aprobado se puede corregir sin cambiar de estado (nunca por debajo de lo recibido).
  const correcting =
    !status &&
    ["approved", "partially_approved", "partially_paid"].includes(claim.status);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: typeof errors = {};
    const amount = parseAmount(approved);
    if (approving || (correcting && approved.trim())) {
      if (!amount || toCents(amount) <= 0n)
        next.approved = "Ingrese el monto aprobado, mayor que cero.";
      else if (toCents(amount) > toCents(claim.amountRequested))
        next.approved = `El monto aprobado no puede superar lo solicitado (${formatMoney(claim.amountRequested, claim.currency)}).`;
      else if (toCents(amount) < toCents(claim.amountReceived))
        next.approved = `No puede ser menor a lo ya recibido (${formatMoney(claim.amountReceived, claim.currency)}).`;
    }
    const number = tracking.trim();
    const trackingChanged = number !== (claim.trackingNumber ?? "");
    if (trackingChanged && !number)
      next.form =
        "El número de seguimiento no se puede dejar vacío una vez registrado.";
    else if (
      !status &&
      !trackingChanged &&
      !note.trim() &&
      !(correcting && approved.trim())
    )
      next.form = "No hay cambios que guardar.";
    setErrors(next);
    if (Object.keys(next).length) return;
    const result = await mutation.run(
      claims.updateClaim(claim.id, {
        ...(status && { status: status as claims.ClaimStatus }),
        ...(trackingChanged && number && { externalReference: number }),
        ...((approving || correcting) && amount && { amountApproved: amount }),
        ...(note.trim() && { note: note.trim() }),
      }),
      "No pudimos actualizar el seguimiento.",
    );
    if (result) onSaved(result.claim);
  }

  return (
    <ClaimDialog
      title="Actualizar seguimiento"
      description="Registre aquí lo que su aseguradora le comunicó. Los pagos se anotan con «Registrar pago recibido»."
      onClose={onClose}
      locked={mutation.busy}
    >
      <form
        className="claims-form claims-form--single"
        onSubmit={(event) => void submit(event)}
        noValidate
      >
        {(mutation.error || errors.form) && (
          <Alert tone="error">{mutation.error ?? errors.form}</Alert>
        )}
        <SelectField
          label="Estado observado"
          value={status}
          hint={
            options.length === 0
              ? "Desde el estado actual no hay cambios manuales de estado."
              : undefined
          }
          onChange={(event) => setStatus(event.target.value)}
        >
          <option value="">
            Mantener estado actual ({claimStatusLabel(claim.status)})
          </option>
          {options.map((key) => (
            <option key={key} value={key}>
              {claimStatusLabel(key)}
            </option>
          ))}
        </SelectField>
        {(approving || correcting) && (
          <FormField
            label={
              correcting
                ? "Corregir monto aprobado (opcional)"
                : "Monto aprobado"
            }
            required={approving}
            inputMode="decimal"
            hint={`Solicitado: ${formatMoney(claim.amountRequested, claim.currency)}`}
            value={approved}
            error={errors.approved}
            onChange={(event) => setApproved(event.target.value)}
          />
        )}
        <FormField
          label="Número de seguimiento"
          maxLength={120}
          value={tracking}
          onChange={(event) => setTracking(event.target.value)}
        />
        <TextAreaField
          label="Nota (opcional)"
          rows={3}
          maxLength={500}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
        <div className="claims-dialog__actions">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" loading={mutation.busy}>
            Guardar seguimiento
          </Button>
        </div>
      </form>
    </ClaimDialog>
  );
}
