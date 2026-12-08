import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  Alert,
  Button,
  Card,
  FormField,
  Spinner,
} from "../../components/design-system";
import AiError from "../../components/intelligence/AiError";
import AnswerResult from "../../components/intelligence/AnswerResult";
import DocumentCheckResult from "../../components/intelligence/DocumentCheckResult";
import { useAction } from "../../hooks/useAction";
import { useAuth } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import { describeApiError } from "../../services/apiErrors";
import * as insurance from "../../services/insuranceService";
import * as claims from "../../services/claimsService";
import type {
  Answer,
  DocumentCheckReply,
} from "../../services/intelligenceService";

const statusNames: Record<claims.ClaimStatus, string> = {
  draft: "Borrador",
  submitted: "Registrado ante la aseguradora",
  in_review: "En revisión",
  information_required: "Información pendiente",
  approved: "Monto aprobado",
  partially_approved: "Aprobación parcial",
  rejected: "No reconocido",
  paid: "Recibido por completo",
  closed: "Cerrado",
};
const typeNames = {
  reimbursement: "Reembolso",
  indemnity: "Indemnización",
} as const;
const dateToday = () => new Date().toISOString().slice(0, 10);

export default function ClaimsPage() {
  const { authorized } = useAuth();
  const [items, setItems] = useState<claims.ClaimTracking[] | null>(null);
  const [policies, setPolicies] = useState<insurance.PolicySummary[]>([]);
  const [documents, setDocuments] = useState<insurance.ManagedDocument[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [filters, setFilters] = useState({
    q: "",
    status: "",
    claimType: "",
    from: "",
    to: "",
  });
  const mounted = useRef(true);
  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await authorized(async (token) => {
        const [claimResult, policyResult, documentResult] = await Promise.all([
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
          claims.listOwnPolicies(token),
          insurance.listDocuments(token),
        ]);
        return { claimResult, policyResult, documentResult };
      });
      if (mounted.current) {
        setItems(data.claimResult.claims);
        setPolicies(data.policyResult.policies);
        setDocuments(
          data.documentResult.documents.filter(
            (doc) => doc.classification === "personal_private",
          ),
        );
      }
    } catch (cause) {
      if (mounted.current && !(cause instanceof StaleSessionError)) {
        setError(
          describeApiError(cause, "No pudimos cargar sus seguimientos."),
        );
        setItems((current) => current ?? []);
      }
    }
  }, [authorized, filters]);
  useEffect(() => {
    mounted.current = true;
    void Promise.resolve().then(() => load());
    return () => {
      mounted.current = false;
    };
  }, [load]);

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
      await load();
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
      await load();
    } catch (cause) {
      if (!(cause instanceof StaleSessionError))
        setError(describeApiError(cause, message));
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
        {policies.length === 0 ? (
          <Alert tone="warning">
            Primero agregue una póliza para asociar su seguimiento.
          </Alert>
        ) : (
          <form className="phase-form" onSubmit={(event) => void submit(event)}>
            <label>
              Póliza
              <select name="policyId" required defaultValue="">
                <option value="" disabled>
                  Seleccione su póliza
                </option>
                {policies.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.policyType} · {p.policyNumberMasked}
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
            <FormField name="title" label="Título" required maxLength={160} />
            <FormField
              name="externalReference"
              label="Referencia de la aseguradora"
              maxLength={120}
            />
            <FormField
              name="eventDate"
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
              <textarea name="description" maxLength={2000} rows={3} />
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
        <h2>Mis seguimientos</h2>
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
              {Object.entries(statusNames).map(([key, name]) => (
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
        {items === null ? (
          <Spinner label="Cargando seguimientos" />
        ) : items.length === 0 ? (
          <p>Aún no tiene seguimientos registrados.</p>
        ) : (
          <div className="phase-list">
            {items.map((claim) => (
              <ClaimCard
                key={claim.id}
                item={claim}
                documents={documents}
                policy={policies.find((p) => p.id === claim.policyId)}
                busy={busy}
                run={run}
                refresh={load}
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
  documents,
  policy,
  busy,
  run,
  refresh,
}: {
  item: claims.ClaimTracking;
  documents: insurance.ManagedDocument[];
  policy: insurance.PolicySummary | undefined;
  busy: boolean;
  refresh: () => Promise<void>;
  run: (
    action: (token: string) => Promise<unknown>,
    message: string,
  ) => Promise<void>;
}) {
  const [assistant, setAssistant] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const assistantAction = useAction();
  const [requirementDocuments, setRequirementDocuments] = useState<
    Record<string, string>
  >({});
  const [documentCheck, setDocumentCheck] = useState<DocumentCheckReply | null>(
    null,
  );
  const [noRequirements, setNoRequirements] = useState(false);
  const checkAction = useAction();
  // Las citas solo se pueden abrir si se conoce la versión vigente que usó el agente.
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
  function ask(event: FormEvent) {
    event.preventDefault();
    setAnswer(null);
    void assistantAction.run(
      claims.askClaimAssistant(item.id, assistant),
      "No pudimos consultar ClaimAssistant.",
      (result) => {
        setAnswer(result);
        void refresh();
      },
    );
  }
  async function checkDocuments() {
    const selected = item.requirements.filter((r) => r.sourceClauseId);
    setDocumentCheck(null);
    setNoRequirements(selected.length === 0);
    if (selected.length === 0) return;
    const done = await checkAction.run(
      async (token) => {
        const selectedDocumentIds = [
          ...new Set(
            selected
              .map((r) => requirementDocuments[r.id])
              .filter((id): id is string => Boolean(id)),
          ),
        ];
        for (const documentId of selectedDocumentIds)
          await claims.attachClaimDocument(item.id, documentId)(token);
        return claims.checkClaimDocuments(
          item.id,
          selected.map((r) => ({
            requirementClauseId: r.sourceClauseId as string,
            documentId: requirementDocuments[r.id] || null,
          })),
        )(token);
      },
      "No pudimos revisar los requisitos.",
      (result) => {
        setDocumentCheck(result);
        void refresh();
      },
    );
    if (!done) void refresh();
  }
  return (
    <details className="phase-claim">
      <summary>
        <span>
          <strong>{item.title}</strong>
          <small>
            {typeNames[item.claimType]} · {item.eventDate} ·{" "}
            {statusNames[item.status]}
          </small>
        </span>
        <span>
          {item.currency} {item.amountRequested}
        </span>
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
            <dd>
              {item.currency} {item.amountRequested}
            </dd>
          </div>
          <div>
            <dt>Aprobado</dt>
            <dd>
              {item.amountApproved
                ? `${item.currency} ${item.amountApproved}`
                : "Pendiente"}
            </dd>
          </div>
          <div>
            <dt>Recibido</dt>
            <dd>
              {item.currency} {item.amountReceived}
            </dd>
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
                    {statusNames[item.status]}
                  </option>
                  {nextOptions.map((s) => (
                    <option key={s} value={s}>
                      {statusNames[s]}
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
              defaultValue={dateToday()}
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
                </li>
              ))}
            </ul>
            {documents.length > 0 &&
              item.requirements.map((requirement) => (
                <label
                  key={`doc-${requirement.id}`}
                  className="phase-document-choice"
                >
                  Documento para «{requirement.title}»
                  <select
                    value={requirementDocuments[requirement.id] ?? ""}
                    onChange={(e) =>
                      setRequirementDocuments({
                        ...requirementDocuments,
                        [requirement.id]: e.target.value,
                      })
                    }
                  >
                    <option value="">Pendiente</option>
                    {documents.map((doc) => (
                      <option key={doc.id} value={doc.id}>
                        {doc.filename}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={busy}
              loading={checkAction.busy}
              onClick={() => void checkDocuments()}
            >
              Consultar DocumentCheck
            </Button>
            {checkAction.busy && <p role="status">Revisando requisitos…</p>}
            <AiError message={checkAction.error} />
            <div className="phase-agent" aria-live="polite">
              {noRequirements && (
                <p>La póliza no tiene requisitos documentales confirmados.</p>
              )}
              {documentCheck && (
                <DocumentCheckResult reply={documentCheck} target={target} />
              )}
            </div>
          </section>
        )}
        {item.documents.length > 0 && (
          <section>
            <h3>Documentos asociados</h3>
            <ul>
              {item.documents.map((doc) => (
                <li key={doc.id}>
                  {doc.filename} · {Math.round(doc.sizeBytes / 1024)} KB
                </li>
              ))}
            </ul>
          </section>
        )}
        <form className="phase-inline" onSubmit={ask}>
          <h3>ClaimAssistant</h3>
          <label>
            Consulta sobre pasos o requisitos
            <input
              value={assistant}
              onChange={(e) => setAssistant(e.target.value)}
              minLength={5}
              maxLength={800}
              required
            />
          </label>
          <Button
            type="submit"
            size="sm"
            disabled={busy}
            loading={assistantAction.busy}
          >
            Consultar
          </Button>
        </form>
        {assistantAction.busy && (
          <p role="status">Consultando ClaimAssistant…</p>
        )}
        <AiError message={assistantAction.error} />
        <div className="phase-agent" aria-live="polite">
          {answer && <AnswerResult answer={answer} target={target} />}
        </div>
        {item.receipts.length > 0 && (
          <section>
            <h3>Abonos registrados</h3>
            <ul>
              {item.receipts.map((r) => (
                <li key={r.id}>
                  {r.receivedOn} · {r.currency} {r.amount}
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
                <time>{new Date(step.occurredAt).toLocaleString("es-CR")}</time>{" "}
                ·{" "}
                {step.fromStatus
                  ? `${statusNames[step.fromStatus as claims.ClaimStatus] ?? step.fromStatus} → `
                  : ""}
                {statusNames[step.toStatus as claims.ClaimStatus] ??
                  step.toStatus}
                {step.note && <p>{step.note}</p>}
              </li>
            ))}
          </ol>
        </section>
      </div>
    </details>
  );
}
