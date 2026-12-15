import { useState, type FormEvent } from "react";
import { Alert, Button, FormField } from "../design-system";
import { ApiError } from "../../services/api";
import * as claims from "../../services/claimsService";
import { formatMoney, localIsoDate } from "../../utils/format";
import ClaimDialog from "./ClaimDialog";
import { APPROVED_PENDING_FORMULA } from "./claimLabels";
import { parseAmount, toCents } from "./claimRules";
import { useClaimMutation } from "./useClaimMutation";

/** Anota un pago que usted ya recibió; el estado «Pago parcial» o «Pagado» lo define el servidor. */
export default function RegisterPaymentDialog({
  claim,
  onClose,
  onSaved,
}: {
  claim: claims.ClaimTracking;
  onClose: () => void;
  onSaved: (claim: claims.ClaimTracking) => void;
}) {
  const mutation = useClaimMutation();
  const today = localIsoDate();
  const pending = claim.finance?.approvedPending ?? "0.00";
  const [amount, setAmount] = useState("");
  const [receivedOn, setReceivedOn] = useState(today);
  const [reference, setReference] = useState("");
  const [errors, setErrors] = useState<{ amount?: string; date?: string }>({});

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: typeof errors = {};
    const value = parseAmount(amount);
    if (!value || toCents(value) <= 0n)
      next.amount = "Ingrese el monto recibido, mayor que cero.";
    else if (toCents(value) > toCents(pending))
      next.amount = `El pago no puede superar el monto aprobado pendiente de pago (${formatMoney(pending, claim.currency)}).`;
    if (!receivedOn) next.date = "Indique la fecha en que recibió el pago.";
    else if (receivedOn > today)
      next.date = "La fecha de recepción no puede ser futura.";
    setErrors(next);
    if (Object.keys(next).length || !value) return;
    const result = await mutation.run(
      claims.recordReceipt(claim.id, {
        amount: value,
        receivedOn,
        ...(reference.trim() && { reference: reference.trim() }),
      }),
      "No pudimos registrar el pago recibido.",
      (cause) =>
        cause instanceof ApiError &&
        cause.status === 409 &&
        cause.code === "DUPLICATE_RECEIPT"
          ? "Este mismo pago ya se registró hace unos segundos. Revise la pestaña Seguimiento antes de intentarlo de nuevo."
          : undefined,
    );
    if (result) onSaved(result.claim);
  }

  return (
    <ClaimDialog
      title="Registrar pago recibido"
      description="Anote el dinero que su aseguradora ya le depositó."
      onClose={onClose}
      locked={mutation.busy}
    >
      <form
        className="claims-form claims-form--single"
        onSubmit={(event) => void submit(event)}
        noValidate
      >
        {mutation.error && <Alert tone="error">{mutation.error}</Alert>}
        <p className="claims-callout">
          Aprobado pendiente de pago:{" "}
          <strong>{formatMoney(pending, claim.currency)}</strong>
        </p>
        <p className="claims-fine">{APPROVED_PENDING_FORMULA}</p>
        <FormField
          label="Monto recibido"
          required
          inputMode="decimal"
          value={amount}
          error={errors.amount}
          onChange={(event) => setAmount(event.target.value)}
        />
        <FormField
          label="Fecha de recepción"
          type="date"
          required
          max={today}
          value={receivedOn}
          error={errors.date}
          onChange={(event) => setReceivedOn(event.target.value)}
        />
        <FormField
          label="Referencia (opcional)"
          maxLength={120}
          placeholder="Ej. número de transferencia"
          value={reference}
          onChange={(event) => setReference(event.target.value)}
        />
        <div className="claims-dialog__actions">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" loading={mutation.busy}>
            Registrar pago
          </Button>
        </div>
      </form>
    </ClaimDialog>
  );
}
