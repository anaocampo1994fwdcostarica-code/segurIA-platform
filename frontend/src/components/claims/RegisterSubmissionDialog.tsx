import { useState, type FormEvent } from "react";
import { Alert, Button, FormField } from "../design-system";
import * as claims from "../../services/claimsService";
import { localIsoDate } from "../../utils/format";
import ClaimDialog from "./ClaimDialog";
import { submissionChangesStatus } from "./claimRules";
import { useClaimMutation } from "./useClaimMutation";

/** Registra cuándo y con qué número presentó usted la solicitud ante su aseguradora. */
export default function RegisterSubmissionDialog({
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
  const [submittedOn, setSubmittedOn] = useState(claim.submittedOn ?? "");
  const [tracking, setTracking] = useState(claim.trackingNumber ?? "");
  const [dateError, setDateError] = useState<string>();
  const changesStatus = submissionChangesStatus(claim.status);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    let problem: string | undefined;
    if (!submittedOn)
      problem = "Indique la fecha en que presentó la solicitud.";
    else if (submittedOn > today)
      problem = "La fecha de presentación no puede ser futura.";
    else if (submittedOn < claim.eventDate)
      problem =
        "La fecha de presentación no puede ser anterior a la fecha de atención.";
    setDateError(problem);
    if (problem) return;
    const number = tracking.trim();
    const result = await mutation.run(
      claims.updateClaim(claim.id, {
        ...(changesStatus && { status: "submitted" as const }),
        submittedOn,
        ...(number && { externalReference: number }),
      }),
      "No pudimos registrar el envío.",
    );
    if (result) onSaved(result.claim);
  }

  return (
    <ClaimDialog
      title="Registrar envío"
      description="Anote cuándo presentó usted la solicitud ante su aseguradora. SegurIA no la envía por usted."
      onClose={onClose}
      locked={mutation.busy}
    >
      <form
        className="claims-form claims-form--single"
        onSubmit={(event) => void submit(event)}
        noValidate
      >
        {mutation.error && <Alert tone="error">{mutation.error}</Alert>}
        <FormField
          label="Fecha de presentación"
          type="date"
          required
          min={claim.eventDate}
          max={today}
          value={submittedOn}
          error={dateError}
          onChange={(event) => setSubmittedOn(event.target.value)}
        />
        <FormField
          label="Número de seguimiento"
          maxLength={120}
          placeholder="Ej. RE-2026-00125"
          hint="Opcional, pero recomendado. Si su aseguradora aún no se lo asigna, complételo después con «Actualizar seguimiento»."
          value={tracking}
          onChange={(event) => setTracking(event.target.value)}
        />
        {changesStatus && (
          <p className="claims-fine">El estado pasará a «Enviado».</p>
        )}
        <div className="claims-dialog__actions">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" loading={mutation.busy}>
            Guardar envío
          </Button>
        </div>
      </form>
    </ClaimDialog>
  );
}
