import { useCallback, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { Alert, Button, Card, FormField } from "../../components/design-system";
import ClaimExpedient from "../../components/claims/ClaimExpedient";
import {
  CLAIM_STATUS_LABELS,
  claimStatusLabel,
} from "../../components/claims/claimLabels";
import ClaimInsights from "../../components/insights/ClaimInsights";
import LoadState from "../../components/intelligence/LoadState";
import { policyTypeLabel } from "../../components/intelligence/labels";
import { useAuth } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import { describeApiError } from "../../services/apiErrors";
import * as insurance from "../../services/insuranceService";
import * as claims from "../../services/claimsService";
import { useResource } from "../../hooks/useResource";
import {
  formatDate,
  formatDateTime,
  formatMoney,
  localIsoDate,
} from "../../utils/format";

const typeNames = {
  reimbursement: "Reembolso",
  indemnity: "Indemnización",
} as const;
/** Pólizas y documentos propios: no dependen de los filtros de la lista. */
async function loadContext(token: string) {
  const policyResult = await claims.listOwnPolicies(token);
  return { policies: policyResult.policies };
}

export default function ClaimsPage() {
  const { authorized } = useAuth();
  // Datos que trae el preanálisis (servicio, fecha y situación): solo rellenan el formulario.
  const [prefill] = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [filters, setFilters] = useState({
    q: "",
    status: "",
    claimType: "",
    from: "",
    to: "",
  });
  const loadClaims = useCallback(
    (token: string) =>
      claims.listClaims(token, {
        ...(filters.q && { q: filters.q }),
        ...(filters.status && {
          status: filters.status as claims.ClaimStatus,
        }),
        ...(filters.claimType && {
          claimType: filters.claimType as "reimbursement" | "indemnity",
        }),
        ...(filters.from && { from: filters.from }),
        ...(filters.to && { to: filters.to }),
      }),
    [filters],
  );
  const claimsResource = useResource(
    loadClaims,
    "No pudimos cargar sus seguimientos.",
  );
  const contextResource = useResource(
    loadContext,
    "No pudimos cargar sus pólizas y documentos.",
  );
  const items = claimsResource.data?.claims;
  const policies = contextResource.data?.policies ?? [];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const policy = policies.find(
      (item) => item.id === String(data.get("policyId")),
    );
    if (!policy) {
      setError("Seleccione una póliza propia.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await authorized(
        (token) =>
          claims.createClaim({
            policyId: policy.id,
            claimType: String(data.get("claimType")) as
              "reimbursement" | "indemnity",
            title: String(data.get("title") ?? ""),
            description: String(data.get("description") ?? ""),
            eventDate: String(data.get("eventDate") ?? ""),
            nextDeadline: String(data.get("nextDeadline") ?? "") || undefined,
            amountRequested: String(data.get("amountRequested") ?? ""),
            currency: String(data.get("currency") ?? "CRC"),
            externalReference: String(data.get("externalReference") ?? ""),
          })(token),
        { safeToRepeat: false },
      );
      form.reset();
      await claimsResource.reload();
    } catch (cause) {
      if (!(cause instanceof StaleSessionError))
        setError(
          describeApiError(cause, "No pudimos registrar el seguimiento."),
        );
    } finally {
      setBusy(false);
    }
  }
  async function run(
    action: (token: string) => Promise<unknown>,
    message: string,
  ) {
    setBusy(true);
    setError(null);
    try {
      await authorized(action, { safeToRepeat: false });
      await claimsResource.reload();
      return true;
    } catch (cause) {
      if (!(cause instanceof StaleSessionError))
        setError(describeApiError(cause, message));
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="insurance-page phase-page">
      <p className="private-portal__eyebrow">Su espacio de asegurado</p>
      <h1>Reembolsos e indemnizaciones</h1>
      <p>
        Registre y organice el seguimiento personal de sus trámites. SegurIA no
        presenta reclamaciones ni determina o garantiza indemnizaciones.
      </p>
      {error && <Alert tone="error">{error}</Alert>}
      <Card>
        <h2>Nuevo seguimiento</h2>
        {(contextResource.error || !contextResource.data) && (
          <LoadState
            error={contextResource.error}
            label="Cargando sus pólizas"
            onRetry={() => void contextResource.reload()}
          />
        )}
        {!contextResource.data ? null : policies.length === 0 ? (
          <Alert tone="warning">
            Primero agregue una póliza para asociar su seguimiento.
          </Alert>
        ) : (
          <form className="phase-form" onSubmit={(event) => void submit(event)}>
            <label>
              Póliza
              <select
                name="policyId"
                required
                defaultValue={
                  policies.some((p) => p.id === prefill.get("policyId"))
                    ? (prefill.get("policyId") ?? "")
                    : ""
                }
              >
                <option value="" disabled>
                  Seleccione su póliza
                </option>
                {policies.map((p) => (
                  <option key={p.id} value={p.id}>
                    {policyTypeLabel(p.policyType)} · {p.policyNumberMasked}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Tipo
              <select name="claimType">
                <option value="reimbursement">Reembolso</option>
                <option value="indemnity">Indemnización</option>
              </select>
            </label>
            <FormField
              name="title"
              defaultValue={(prefill.get("title") ?? "").slice(0, 160)}
              label="Título"
              placeholder="Ej. Consulta médica, reparación del vehículo"
              required
              maxLength={160}
            />
            <FormField
              name="externalReference"
              label="Referencia de la aseguradora"
              placeholder="Ej. RE-2026-00125 (opcional)"
              maxLength={120}
            />
            <FormField
              name="eventDate"
              defaultValue={
                /^\d{4}-\d{2}-\d{2}$/.test(prefill.get("eventDate") ?? "")
                  ? (prefill.get("eventDate") ?? "")
                  : ""
              }
              label="Fecha del evento"
              type="date"
              required
            />
            <FormField
              name="nextDeadline"
              label="Próxima fecha de seguimiento"
              type="date"
            />
            <FormField
              name="amountRequested"
              label="Monto solicitado"
              placeholder="Ej. 125000"
              type="number"
              min="0.01"
              step="0.01"
              required
            />
            <label>
              Moneda
              <select name="currency" required>
                <option value="CRC">CRC</option>
                <option value="USD">USD</option>
              </select>
            </label>
            <label className="phase-form__wide">
              Descripción
              <textarea
                placeholder="Describa brevemente el motivo del trámite (opcional)"
                name="description"
                defaultValue={(prefill.get("description") ?? "").slice(0, 300)}
                maxLength={2000}
                rows={3}
              />
            </label>
            <div className="phase-form__wide">
              <Button type="submit" loading={busy}>
                Guardar seguimiento
              </Button>
            </div>
          </form>
        )}
      </Card>
      <Card>
        <h2>Mis trámites</h2>
        <div className="phase-filters">
          <FormField
            label="Buscar"
            value={filters.q}
            onChange={(e) => setFilters({ ...filters, q: e.target.value })}
          />
          <label>
            Estado
            <select
              value={filters.status}
              onChange={(e) =>
                setFilters({ ...filters, status: e.target.value })
              }
            >
              <option value="">Todos</option>
              {Object.entries(CLAIM_STATUS_LABELS).map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Tipo
            <select
              value={filters.claimType}
              onChange={(e) =>
                setFilters({ ...filters, claimType: e.target.value })
              }
            >
              <option value="">Todos</option>
              <option value="reimbursement">Reembolso</option>
              <option value="indemnity">Indemnización</option>
            </select>
          </label>
          <FormField
            label="Desde"
            type="date"
            value={filters.from}
            onChange={(e) => setFilters({ ...filters, from: e.target.value })}
          />
          <FormField
            label="Hasta"
            type="date"
            value={filters.to}
            onChange={(e) => setFilters({ ...filters, to: e.target.value })}
          />
        </div>
        {(claimsResource.error || !items) && (
          <LoadState
            error={claimsResource.error}
            label="Cargando seguimientos"
            onRetry={() => void claimsResource.reload()}
          />
        )}
        {!items ? null : items.length === 0 ? (
          <p>Aún no tiene seguimientos registrados.</p>
        ) : (
          <div className="phase-list">
            {items.map((claim) => (
              <ClaimCard
                key={claim.id}
                item={claim}
                policy={policies.find((p) => p.id === claim.policyId)}
                busy={busy}
                run={run}
                authorized={authorized}
              />
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function ClaimCard({
  item,
  policy,
  busy,
  run,
  authorized,
}: {
  item: claims.ClaimTracking;
  policy: insurance.PolicySummary | undefined;
  busy: boolean;
  authorized: ReturnType<typeof useAuth>["authorized"];
  run: (
    action: (token: string) => Promise<unknown>,
    message: string,
  ) => Promise<boolean>;
}) {
  const [opened, setOpened] = useState(false);
  // Las citas solo se pueden abrir si se conoce la versión vigente usada en el análisis.
  const target =
    policy?.currentVersion?.status === "active"
      ? { policyId: item.policyId, versionId: policy.currentVersion.id }
      : undefined;
  const canUpdate = !["paid", "closed", "rejected"].includes(item.status);
  const approved =
    item.amountApproved !== null &&
    ["approved", "partially_approved"].includes(item.status);
  const nextOptions: claims.ClaimStatus[] =
    item.status === "draft"
      ? ["submitted", "closed"]
      : item.status === "submitted"
        ? [
            "in_review",
            "information_required",
            "approved",
            "partially_approved",
            "rejected",
            "closed",
          ]
        : item.status === "in_review"
          ? [
              "information_required",
              "approved",
              "partially_approved",
              "rejected",
              "closed",
            ]
          : item.status === "information_required"
            ? [
                "submitted",
                "in_review",
                "approved",
                "partially_approved",
                "rejected",
                "closed",
              ]
            : ["closed"];
  return (
    <details
      className="phase-claim"
      onToggle={(event) => setOpened(event.currentTarget.open)}
    >
      <summary>
        <span>
          <strong>{item.title}</strong>
          <small>
            {typeNames[item.claimType]} · {formatDate(item.eventDate)} ·{" "}
            {CLAIM_STATUS_LABELS[item.status]}
          </small>
        </span>
        <span>{formatMoney(item.amountRequested, item.currency)}</span>
        {item.deadlineStatus === "overdue" && (
          <span className="phase-deadline">Plazo vencido</span>
        )}
        {item.deadlineStatus === "upcoming" && (
          <span className="phase-deadline">Próximo plazo</span>
        )}
      </summary>
      <div className="phase-claim__body">
        <p>{item.description || "Sin descripción adicional."}</p>
        <dl className="phase-totals">
          <div>
            <dt>Solicitado</dt>
            <dd>{formatMoney(item.amountRequested, item.currency)}</dd>
          </div>
          <div>
            <dt>Aprobado</dt>
            <dd>
              {item.amountApproved
                ? formatMoney(item.amountApproved, item.currency)
                : "Pendiente"}
            </dd>
          </div>
          <div>
            <dt>Recibido</dt>
            <dd>{formatMoney(item.amountReceived, item.currency)}</dd>
          </div>
        </dl>
        {item.externalReference && <p>Referencia: {item.externalReference}</p>}
        {canUpdate && (
          <section>
            <h3>Actualizar seguimiento</h3>
            <form
              className="phase-inline"
              onSubmit={(e) => {
                e.preventDefault();
                const d = new FormData(e.currentTarget);
                const status = String(d.get("status")) as claims.ClaimStatus;
                const amountApproved = String(d.get("amountApproved") ?? "");
                void run(
                  (token) =>
                    claims.updateClaim(item.id, {
                      status,
                      ...(amountApproved && { amountApproved }),
                      note: "Actualización registrada por el titular.",
                    })(token),
                  "No pudimos actualizar el estado o monto.",
                );
              }}
            >
              <label>
                Estado observado
                <select name="status" defaultValue={item.status}>
                  <option value={item.status}>
                    {CLAIM_STATUS_LABELS[item.status]}
                  </option>
                  {nextOptions.map((s) => (
                    <option key={s} value={s}>
                      {CLAIM_STATUS_LABELS[s]}
                    </option>
                  ))}
                </select>
              </label>
              {nextOptions.some((s) =>
                ["approved", "partially_approved"].includes(s),
              ) && (
                <FormField
                  label="Monto aprobado"
                  name="amountApproved"
                  type="number"
                  min="0.01"
                  step="0.01"
                  defaultValue={item.amountApproved ?? ""}
                />
              )}
              <Button type="submit" size="sm" disabled={busy}>
                Guardar estado
              </Button>
            </form>
          </section>
        )}
        {approved && (
          <form
            className="phase-inline"
            onSubmit={(e) => {
              e.preventDefault();
              const d = new FormData(e.currentTarget);
              void run(
                (token) =>
                  claims.recordReceipt(item.id, {
                    amount: String(d.get("amount")),
                    receivedOn: String(d.get("receivedOn")),
                    reference: String(d.get("reference") ?? ""),
                  })(token),
                "No pudimos registrar el pago recibido.",
              );
            }}
          >
            <h3>Registrar monto recibido</h3>
            <FormField
              label="Monto"
              name="amount"
              type="number"
              min="0.01"
              step="0.01"
              required
            />
            <FormField
              label="Fecha de recepción"
              name="receivedOn"
              type="date"
              defaultValue={localIsoDate()}
              required
            />
            <FormField label="Referencia" name="reference" maxLength={120} />
            <Button type="submit" size="sm" disabled={busy}>
              Registrar abono
            </Button>
          </form>
        )}
        {item.requirements.length > 0 && (
          <section>
            <h3>Requisitos de la póliza</h3>
            <ul className="phase-requirements">
              {item.requirements.map((requirement) => (
                <li key={requirement.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={requirement.fulfilled}
                      onChange={(e) =>
                        void run(
                          (token) =>
                            claims.fulfillRequirement(
                              item.id,
                              requirement.id,
                              e.target.checked,
                            )(token),
                          "No pudimos actualizar el requisito.",
                        )
                      }
                    />{" "}
                    <strong>{requirement.title}</strong> ·{" "}
                    {requirement.fulfilled ? "Reunido" : "Pendiente"}
                  </label>
                  <p>{requirement.description}</p>
                  {item.documents.length > 0 && (
                    <div>
                      <label htmlFor={`evidence-${item.id}-${requirement.id}`}>
                        Asociar documento del expediente
                      </label>
                      <select
                        id={`evidence-${item.id}-${requirement.id}`}
                        defaultValue=""
                        disabled={busy}
                        onChange={(event) => {
                          const documentId = event.target.value;
                          if (documentId)
                            void run(
                              (token) =>
                                claims.linkRequirementDocument(
                                  item.id,
                                  requirement.id,
                                  documentId,
                                )(token),
                              "No pudimos asociar el documento al requisito.",
                            );
                        }}
                      >
                        <option value="">Seleccione un documento</option>
                        {item.documents.map((document) => (
                          <option key={document.id} value={document.id}>
                            {document.filename}
                          </option>
                        ))}
                      </select>
                      <ul>
                        {(item.requirementEvidence ?? [])
                          .filter(
                            (link) =>
                              link.requirementId === requirement.id &&
                              link.reviewStatus !== "retired",
                          )
                          .map((link) => (
                            <li key={link.id}>
                              {item.documents.find(
                                (document) => document.id === link.documentId,
                              )?.filename ?? "Documento asociado"}
                              {
                                " · Asociado, pendiente de revisión orientativa "
                              }
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void run(
                                    (token) =>
                                      claims.linkRequirementDocument(
                                        item.id,
                                        requirement.id,
                                        link.documentId,
                                        "retired",
                                      )(token),
                                    "No pudimos retirar el vínculo.",
                                  )
                                }
                              >
                                Retirar vínculo
                              </button>
                            </li>
                          ))}
                      </ul>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
        <ClaimExpedient claimId={item.id} authorized={authorized} />
        <section aria-labelledby={`claim-ai-${item.id}`}>
          <h3 id={`claim-ai-${item.id}`}>Revisión y orientación del trámite</h3>
          {opened && <ClaimInsights claimId={item.id} target={target} />}
        </section>
        {item.receipts.length > 0 && (
          <section>
            <h3>Abonos registrados</h3>
            <ul>
              {item.receipts.map((r) => (
                <li key={r.id}>
                  {formatDate(r.receivedOn)} ·{" "}
                  {formatMoney(r.amount, r.currency)}
                  {r.reference ? ` · ${r.reference}` : ""}
                </li>
              ))}
            </ul>
          </section>
        )}
        <section>
          <h3>Historial</h3>
          <ol className="phase-history">
            {item.history.map((step) => (
              <li key={step.id}>
                <time dateTime={step.occurredAt}>
                  {formatDateTime(step.occurredAt)}
                </time>{" "}
                ·{" "}
                {step.fromStatus
                  ? `${claimStatusLabel(step.fromStatus)} → `
                  : ""}
                {claimStatusLabel(step.toStatus)}
                {step.note && <p>{step.note}</p>}
              </li>
            ))}
          </ol>
        </section>
      </div>
    </details>
  );
}
