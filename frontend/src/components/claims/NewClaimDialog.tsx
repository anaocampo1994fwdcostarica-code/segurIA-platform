import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Alert, Button, FormField } from "../design-system";
import * as claims from "../../services/claimsService";
import type { PolicySummary } from "../../services/insuranceService";
import { policyTypeLabel } from "../intelligence/labels";
import { localIsoDate } from "../../utils/format";
import ClaimDialog from "./ClaimDialog";
import { SelectField, TextAreaField } from "./ClaimField";
import { CARE_TYPES, CARE_TYPE_LABELS } from "./claimLabels";
import { parseAmount, toCents } from "./claimRules";
import { useClaimMutation } from "./useClaimMutation";

export interface NewClaimPrefill {
  policyId?: string;
  careType?: string;
  eventDate?: string;
  description?: string;
}
interface Values {
  policyId: string;
  careType: string;
  eventDate: string;
  providerName: string;
  amountPaidProvider: string;
  amountRequested: string;
  currency: string;
  description: string;
}

const policyCurrency = (policy?: PolicySummary) =>
  policy?.currency === "CRC" || policy?.currency === "USD"
    ? policy.currency
    : null;

export default function NewClaimDialog({
  policies,
  policiesError,
  prefill,
  onRetryPolicies,
  onClose,
  onCreated,
}: {
  /** `null` mientras se consultan. */
  policies: PolicySummary[] | null;
  policiesError: string | null;
  prefill?: NewClaimPrefill;
  onRetryPolicies: () => void;
  onClose: () => void;
  onCreated: (claim: claims.ClaimTracking) => void;
}) {
  const mutation = useClaimMutation();
  const today = localIsoDate();
  const [values, setValues] = useState<Values>(() => ({
    policyId: prefill?.policyId ?? "",
    careType: prefill?.careType ?? "",
    eventDate: prefill?.eventDate ?? "",
    providerName: "",
    amountPaidProvider: "",
    amountRequested: "",
    currency: "CRC",
    description: prefill?.description ?? "",
  }));
  const [errors, setErrors] = useState<Partial<Record<keyof Values, string>>>(
    {},
  );
  // Con una sola póliza se elige sola; un identificador ajeno o desconocido se ignora.
  const selectedPolicyId = policies?.some((item) => item.id === values.policyId)
    ? values.policyId
    : policies?.length === 1
      ? (policies[0]?.id ?? "")
      : "";
  const fixedCurrency = policyCurrency(
    policies?.find((item) => item.id === selectedPolicyId),
  );
  const currency = fixedCurrency ?? values.currency;
  const set = (key: keyof Values) => (value: string) =>
    setValues((previous) => ({ ...previous, [key]: value }));

  function validate() {
    const next: Partial<Record<keyof Values, string>> = {};
    if (!selectedPolicyId) next.policyId = "Seleccione una póliza.";
    if (!values.careType) next.careType = "Seleccione el tipo de atención.";
    if (!values.eventDate) next.eventDate = "Indique la fecha de atención.";
    else if (values.eventDate > today)
      next.eventDate = "La fecha de atención no puede ser futura.";
    if (!values.providerName.trim())
      next.providerName = "Indique el proveedor que le atendió.";
    const paid = parseAmount(values.amountPaidProvider);
    const requested = parseAmount(values.amountRequested);
    if (!paid || toCents(paid) <= 0n)
      next.amountPaidProvider =
        "Ingrese el monto pagado al proveedor (por ejemplo 45000 o 45000.50).";
    if (!requested || toCents(requested) <= 0n)
      next.amountRequested =
        "Ingrese el monto que solicita recuperar (por ejemplo 36000).";
    else if (paid && toCents(requested) > toCents(paid))
      next.amountRequested =
        "El monto solicitado no puede ser mayor que lo pagado al proveedor.";
    setErrors(next);
    return Object.keys(next).length ? null : { paid, requested };
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amounts = validate();
    if (!amounts?.paid || !amounts.requested) return;
    const result = await mutation.run(
      claims.createClaim({
        policyId: selectedPolicyId,
        careType: values.careType as claims.CareType,
        eventDate: values.eventDate,
        providerName: values.providerName.trim(),
        amountPaidProvider: amounts.paid,
        amountRequested: amounts.requested,
        currency: currency as "CRC" | "USD",
        ...(values.description.trim() && {
          description: values.description.trim(),
        }),
      }),
      "No pudimos registrar el reembolso.",
    );
    if (result) onCreated(result.claim);
  }

  return (
    <ClaimDialog
      title="Nuevo reembolso"
      description="Anote una atención por la que pagó y quiere recuperar. El número de seguimiento y la fecha de presentación se registran después, cuando envíe la solicitud."
      onClose={onClose}
      locked={mutation.busy}
      wide
    >
      {!policies ? (
        <p role="status">
          {policiesError ?? "Cargando sus pólizas…"}{" "}
          {policiesError && (
            <Button type="button" variant="secondary" onClick={onRetryPolicies}>
              Reintentar
            </Button>
          )}
        </p>
      ) : policies.length === 0 ? (
        <Alert tone="warning">
          Primero agregue una póliza para asociar su reembolso.{" "}
          <Link to="/asegurado/polizas">Ir a Analizar mi póliza</Link>
        </Alert>
      ) : (
        <form
          className="claims-form"
          onSubmit={(event) => void submit(event)}
          noValidate
        >
          {mutation.error && <Alert tone="error">{mutation.error}</Alert>}
          <SelectField
            label="Póliza"
            required
            value={selectedPolicyId}
            error={errors.policyId}
            onChange={(event) => set("policyId")(event.target.value)}
          >
            <option value="">Seleccione su póliza</option>
            {policies.map((item) => (
              <option key={item.id} value={item.id}>
                {policyTypeLabel(item.policyType)}
                {item.insurerName ? ` · ${item.insurerName}` : ""} ·{" "}
                {item.policyNumberMasked}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Tipo de atención"
            required
            value={values.careType}
            error={errors.careType}
            onChange={(event) => set("careType")(event.target.value)}
          >
            <option value="">Seleccione el tipo</option>
            {CARE_TYPES.map((key) => (
              <option key={key} value={key}>
                {CARE_TYPE_LABELS[key]}
              </option>
            ))}
          </SelectField>
          <FormField
            label="Fecha de atención"
            type="date"
            required
            max={today}
            value={values.eventDate}
            error={errors.eventDate}
            onChange={(event) => set("eventDate")(event.target.value)}
          />
          <FormField
            label="Proveedor"
            required
            maxLength={160}
            placeholder="Ej. Clínica o profesional que le atendió"
            value={values.providerName}
            error={errors.providerName}
            onChange={(event) => set("providerName")(event.target.value)}
          />
          <FormField
            label="Monto pagado al proveedor"
            required
            inputMode="decimal"
            placeholder="Ej. 45000"
            value={values.amountPaidProvider}
            error={errors.amountPaidProvider}
            onChange={(event) => set("amountPaidProvider")(event.target.value)}
          />
          <FormField
            label="Monto que solicita recuperar"
            required
            inputMode="decimal"
            placeholder="Ej. 36000"
            hint="No puede superar lo pagado al proveedor."
            value={values.amountRequested}
            error={errors.amountRequested}
            onChange={(event) => set("amountRequested")(event.target.value)}
          />
          <SelectField
            label="Moneda"
            value={currency}
            disabled={Boolean(fixedCurrency)}
            hint={fixedCurrency ? "Es la moneda de su póliza." : undefined}
            onChange={(event) => set("currency")(event.target.value)}
          >
            <option value="CRC">Colones (₡)</option>
            <option value="USD">Dólares (USD)</option>
          </SelectField>
          <TextAreaField
            className="claims-form__wide"
            label="Observaciones (opcional)"
            rows={3}
            maxLength={2000}
            value={values.description}
            onChange={(event) => set("description")(event.target.value)}
          />
          <div className="claims-dialog__actions claims-form__wide">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" loading={mutation.busy}>
              Guardar reembolso
            </Button>
          </div>
        </form>
      )}
    </ClaimDialog>
  );
}
