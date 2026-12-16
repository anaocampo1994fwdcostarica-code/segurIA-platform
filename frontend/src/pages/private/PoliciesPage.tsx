import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  Alert,
  ScreenHeader,
  Button,
  Card,
  FormField,
  Spinner,
} from "../../components/design-system";
import LoadState from "../../components/intelligence/LoadState";
import Icon from "../../components/private/Icon";
import PdfFilePicker from "../../components/pdf/PdfFilePicker";
import PdfViewer from "../../components/pdf/PdfViewer";
import ConfirmedPolicySummary from "../../components/policies/ConfirmedPolicySummary";
import { isConfirmed } from "../../components/policies/policyState";
import PolicyInsurerLink from "../../components/policies/PolicyInsurerLink";
import { useAuth } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import {
  describeApiError,
  describeUploadError,
} from "../../services/apiErrors";
import * as insurance from "../../services/insuranceService";
import * as ai from "../../services/intelligenceService";
import { ApiError } from "../../services/api";
import { useResource } from "../../hooks/useResource";
import { formatDate, formatMoney } from "../../utils/format";

const TYPES: Record<insurance.PolicyType, string> = {
  medical: "Médico",
  auto: "Automóvil",
  life: "Vida",
  travel: "Viaje",
  home: "Hogar",
};

const loadPolicies = (token: string) => insurance.listPolicies(token);
/** Ancla de la lista de pólizas: el inicio enlaza a «/asegurado/polizas#mis-polizas». */
const POLICY_LIST_ID = "mis-polizas";
export function PoliciesPage() {
  const { authorized } = useAuth();
  const navigate = useNavigate();
  // Quien llega desde «Ver mis pólizas» espera ver la lista, no solo el formulario de carga.
  const showList = useLocation().hash === `#${POLICY_LIST_ID}`;
  useEffect(() => {
    if (showList) {
      const list = document.getElementById(POLICY_LIST_ID);
      list?.scrollIntoView?.({ block: "start" });
      list?.focus({ preventScroll: true });
    }
  }, [showList]);
  const policiesResource = useResource(
    loadPolicies,
    "No pudimos cargar sus pólizas.",
  );
  const policies = policiesResource.data?.policies;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const formElement = event.currentTarget;
    const file = (
      formElement.elements.namedItem("file") as HTMLInputElement | null
    )?.files?.[0];
    if (!file || file.size === 0) {
      setError("Seleccione el PDF original de su póliza.");
      return;
    }
    const input: insurance.PolicyInput = {
      // La demostración académica actual se realiza con seguro médico.
      policyType: "medical",
    };
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const created = await authorized(
        (token) => insurance.createPolicy(input, file, token),
        {
          safeToRepeat: false,
        },
      );
      formElement.reset();
      setSaved(true);
      await policiesResource.reload();
      await authorized(
        async (token) => {
          const consent = await ai.getAiConsent(token);
          if (consent.available && consent.granted) {
            setAnalyzing(true);
            await ai.analyzePolicy(
              token,
              {
                policyId: created.policy.id,
                versionId: created.policy.versionId,
              },
              false,
            );
          }
        },
        { safeToRepeat: false },
      ).catch(() => undefined);
      navigate(
        `/asegurado/polizas/${created.policy.id}/analisis?versionId=${encodeURIComponent(created.policy.versionId)}`,
      );
    } catch (e) {
      if (e instanceof ApiError && e.code === "DUPLICATE_POLICY_DOCUMENT") {
        const details = e.detalles as {
          policyId?: unknown;
          versionId?: unknown;
        } | null;
        if (
          typeof details?.policyId === "string" &&
          typeof details.versionId === "string"
        ) {
          try {
            const target = {
              policyId: details.policyId,
              versionId: details.versionId,
            };
            await authorized(
              async (token) => {
                const [consent, existing] = await Promise.all([
                  ai.getAiConsent(token),
                  ai.getAnalysis(token, target),
                ]);
                if (
                  consent.available &&
                  consent.granted &&
                  existing.status === "not_started"
                ) {
                  setAnalyzing(true);
                  await ai.analyzePolicy(token, target, false);
                }
              },
              { safeToRepeat: false },
            );
            navigate(
              `/asegurado/polizas/${target.policyId}/analisis?versionId=${encodeURIComponent(target.versionId)}`,
            );
            return;
          } catch {
            // El análisis asociado se puede abrir igualmente para ver su estado.
            navigate(
              `/asegurado/polizas/${details.policyId}/analisis?versionId=${encodeURIComponent(details.versionId)}`,
            );
            return;
          }
        }
      }
      if (!(e instanceof StaleSessionError))
        setError(
          describeUploadError(
            e,
            "No pudimos guardar el documento. Revise el PDF e intente nuevamente.",
          ),
        );
    } finally {
      setBusy(false);
      setAnalyzing(false);
    }
  }
  // Lo que el titular viene a consultar: su póliza confirmada, antes que cargar otro documento.
  const confirmed = policies?.find(isConfirmed);
  const upload = (
    <Card>
      <h2>Cargue el documento de su póliza</h2>
      <form className="insurance-form" onSubmit={(event) => void create(event)}>
        <PdfFilePicker
          label="Arrastre o seleccione su PDF"
          required
          status={busy ? "saving" : saved ? "saved" : "idle"}
          onFileChange={() => setSaved(false)}
        />
        <p>
          Su documento original se almacena de forma privada. Tamaño máximo
          admitido: 15 MB.
        </p>
        <Button className="pdf-submit" type="submit" disabled={busy}>
          {analyzing
            ? "Analizando su póliza…"
            : busy
              ? "Preparando análisis…"
              : "Analizar mi póliza"}
        </Button>
      </form>
      <div role="status">
        {analyzing && (
          <p className="ai-loading">
            <Spinner label="Analizando" />
            <span>
              Analizando su póliza… Al terminar verá aquí mismo su resumen.
            </span>
          </p>
        )}
      </div>
    </Card>
  );
  return (
    <div className="insurance-page">
      <ScreenHeader
        title="Analizar mi póliza"
        description="Conozca qué cubre su seguro, sus beneficios, costos y condiciones."
        icon={<Icon name="policy" />}
      />
      {error && <Alert tone="error">{error}</Alert>}
      {confirmed && <ConfirmedPolicySummary policy={confirmed} />}
      {confirmed ? (
        // La póliza confirmada va primero; cargar otro documento queda como acción secundaria.
        <details>
          <summary>Cargar otra póliza</summary>
          {upload}
        </details>
      ) : (
        upload
      )}
      <Card>
        <h2>¿Qué información podrá conocer?</h2>
        <p>
          Coberturas y beneficios contratados; deducibles, copagos y coaseguros;
          límites y sublímites; exclusiones y restricciones; requisitos y
          condiciones; procedimientos para utilizar el seguro.
        </p>
      </Card>
      <details
        id={POLICY_LIST_ID}
        open={showList}
        tabIndex={-1}
        className={showList ? "policy-list--first" : undefined}
      >
        <summary>Mis pólizas</summary>
        <section aria-labelledby="policy-list-title">
          <h2 id="policy-list-title">Mis pólizas</h2>
          {(policiesResource.error || !policies) && (
            <LoadState
              error={policiesResource.error}
              label="Cargando pólizas"
              onRetry={() => void policiesResource.reload()}
            />
          )}
          {!policies ? null : policies.length === 0 ? (
            <Card>
              <p>Aún no hay pólizas registradas.</p>
            </Card>
          ) : (
            <ul className="insurance-list">
              {policies.map((policy) => (
                <li key={policy.id}>
                  <Card>
                    <div>
                      <span className="insurance-tag">
                        {TYPES[policy.policyType]}
                      </span>
                      <h3>
                        {TYPES[policy.policyType]} · {policy.policyNumberMasked}
                      </h3>
                      <p>
                        {policy.insurerName ?? "Aseguradora no especificada"}
                      </p>
                      <p>
                        Versión {policy.currentVersion?.versionNumber ?? 1} ·{" "}
                        {policy.status === "active"
                          ? "Vigente"
                          : policy.status === "needs_review"
                            ? "Requiere revisión"
                            : "Registrada"}
                      </p>
                    </div>
                    <div className="insurance-actions">
                      <Link
                        className="ds-button ds-button--secondary"
                        to={`/asegurado/polizas/${policy.id}`}
                      >
                        Ver detalle
                      </Link>
                      <Link
                        className="ds-button ds-button--ghost"
                        to={`/asegurado/polizas/${policy.id}/analisis`}
                      >
                        Ver resumen de mi póliza
                      </Link>
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </section>
      </details>
    </div>
  );
}

export function PolicyDetailPage() {
  const { policyId = "" } = useParams();
  const { authorized } = useAuth();
  const loadPolicy = useCallback(
    (token: string) => insurance.getPolicy(policyId, token),
    [policyId],
  );
  const policyResource = useResource(
    loadPolicy,
    "No pudimos cargar esta póliza.",
  );
  const policy = policyResource.data?.policy;
  // «Subir nueva versión» (desde Analizar mi póliza) llega con #nueva-version: abre y muestra ese formulario.
  const wantsNewVersion = useLocation().hash === "#nueva-version";
  const currentVersionId = policy?.currentVersion?.id ?? "";
  const loadAnalysis = useCallback(
    (token: string) =>
      ai.getAnalysis(token, { policyId, versionId: currentVersionId }),
    [policyId, currentVersionId],
  );
  const analysisResource = useResource(
    currentVersionId ? loadAnalysis : null,
    "No pudimos cargar los datos guardados del análisis.",
  );
  const documentData = analysisResource.data?.documentData;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(wantsNewVersion);
  const focusDocuments = useRef(false);
  const [benefitResolution, setBenefitResolution] =
    useState<insurance.BenefitResolution | null>(null);
  const [contractClauses, setContractClauses] = useState<
    insurance.ContractClause[]
  >([]);
  const [clauseResolution, setClauseResolution] =
    useState<insurance.ContractClauseResolution | null>(null);
  const [contractAnalysisNotice, setContractAnalysisNotice] = useState<
    string | null
  >(null);
  useEffect(() => {
    if (wantsNewVersion && advancedOpen && policy)
      document
        .getElementById("nueva-version")
        ?.scrollIntoView?.({ behavior: "smooth", block: "center" });
  }, [wantsNewVersion, advancedOpen, policy]);
  useEffect(() => {
    if (!advancedOpen || !focusDocuments.current) return;
    document
      .getElementById("advanced-documents")
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
    focusDocuments.current = false;
  }, [advancedOpen]);
  useEffect(() => {
    if (!policyId) return;
    let active = true;
    void authorized((token) =>
      insurance.listPolicyContractClauses(policyId, token),
    )
      .then((response) => {
        if (active) setContractClauses(response.clauses);
      })
      .catch(() => {
        if (active) setContractClauses([]);
      });
    return () => {
      active = false;
    };
  }, [authorized, policyId]);
  async function submitVersion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const file = (
      formElement.elements.namedItem("file") as HTMLInputElement | null
    )?.files?.[0];
    if (!file || !file.size) {
      setError("Seleccione un PDF.");
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const added = await authorized(
        (token) =>
          insurance.addPolicyVersion(
            policyId,
            String(form.get("effectiveFrom") ?? ""),
            file,
            token,
          ),
        { safeToRepeat: false },
      );
      formElement.reset();
      setSaved(true);
      await policyResource.reload();
      // Igual que al crear la póliza: si la IA está autorizada, la versión nueva se analiza.
      // Si la llamada falla el error se descarta y no hay reintento (R139); el titular puede
      // pulsar «Analizar póliza» (R138).
      await authorized(
        async (token) => {
          const consent = await ai.getAiConsent(token);
          if (consent.available && consent.granted)
            await ai.analyzePolicy(
              token,
              { policyId, versionId: added.version.id },
              false,
            );
        },
        { safeToRepeat: false },
      ).catch(() => undefined);
    } catch (e) {
      if (!(e instanceof StaleSessionError))
        setError(describeUploadError(e, "No pudimos agregar la versión."));
    } finally {
      setBusy(false);
    }
  }
  async function confirm(versionId: string) {
    setBusy(true);
    setError(null);
    try {
      await authorized(
        (token) => insurance.confirmPolicyVersion(policyId, versionId, token),
        { safeToRepeat: false },
      );
      await policyResource.reload();
    } catch (e) {
      if (!(e instanceof StaleSessionError))
        setError(
          describeApiError(
            e,
            "No se pudo confirmar la versión. Los PDF sin texto requieren revisión.",
          ),
        );
    } finally {
      setBusy(false);
    }
  }
  async function submitContractDocument(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const file = (
      formElement.elements.namedItem("file") as HTMLInputElement | null
    )?.files?.[0];
    if (!file?.size) {
      setError("Seleccione un PDF contractual.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await authorized(
        (token) =>
          insurance.addContractDocument(
            policyId,
            {
              documentType: String(form.get("documentType") ?? ""),
              effectiveFrom:
                String(form.get("effectiveFrom") ?? "") || undefined,
              effectiveTo: String(form.get("effectiveTo") ?? "") || undefined,
            },
            file,
            token,
          ),
        { safeToRepeat: false },
      );
      formElement.reset();
      await policyResource.reload();
    } catch (error) {
      if (!(error instanceof StaleSessionError))
        setError(
          describeUploadError(
            error,
            "No pudimos agregar el documento contractual.",
          ),
        );
    } finally {
      setBusy(false);
    }
  }
  async function confirmContractSource(
    event: FormEvent<HTMLFormElement>,
    documentId: string,
  ) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await authorized(
        (token) =>
          insurance.confirmContractDocument(
            policyId,
            documentId,
            Number(form.get("pageNumber")),
            String(form.get("quote") ?? ""),
            token,
          ),
        { safeToRepeat: false },
      );
      await policyResource.reload();
    } catch (error) {
      if (!(error instanceof StaleSessionError))
        setError(
          describeApiError(error, "No se pudo verificar la cita del PDF."),
        );
    } finally {
      setBusy(false);
    }
  }
  async function analyzeContractDocument(documentId: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setContractAnalysisNotice(null);
    try {
      const result = await authorized(
        (token) =>
          insurance.analyzePolicyContractDocument(policyId, documentId, token),
        { safeToRepeat: false },
      );
      setContractClauses((current) => {
        const byId = new Map(current.map((clause) => [clause.id, clause]));
        result.clauses.forEach((clause) => byId.set(clause.id, clause));
        return [...byId.values()];
      });
      setContractAnalysisNotice(
        result.clauses.length
          ? `Análisis ${result.mode}; ${result.clauses.length} propuesta(s) pendiente(s) de revisión humana.`
          : "No se obtuvo evidencia suficiente. No se usó OCR.",
      );
      setClauseResolution(null);
    } catch (error) {
      if (!(error instanceof StaleSessionError))
        setError(
          describeApiError(
            error,
            "No se pudo analizar el texto de este documento.",
          ),
        );
    } finally {
      setBusy(false);
    }
  }
  async function analyzeContractExpedient() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setContractAnalysisNotice(null);
    try {
      const result = await authorized(
        (token) => insurance.analyzePolicyContractExpedient(policyId, token),
        { safeToRepeat: false },
      );
      setContractClauses((current) => {
        const byId = new Map(current.map((clause) => [clause.id, clause]));
        result.clauses.forEach((clause) => byId.set(clause.id, clause));
        return [...byId.values()];
      });
      setContractAnalysisNotice(
        result.clauses.length
          ? `Lectura conjunta ${result.mode} de ${result.sourceCount} documento(s); ${result.clauses.length} propuesta(s) pendientes de revisión humana.`
          : "No se obtuvo evidencia suficiente del expediente. No se usó OCR.",
      );
      setClauseResolution(null);
    } catch (error) {
      if (!(error instanceof StaleSessionError))
        setError(
          describeApiError(
            error,
            "No se pudo analizar el expediente contractual.",
          ),
        );
    } finally {
      setBusy(false);
    }
  }
  async function confirmReaderClause(clauseId: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await authorized(
        (token) =>
          insurance.confirmPolicyReaderClause(policyId, clauseId, token),
        { safeToRepeat: false },
      );
      setContractClauses((current) =>
        current.map((clause) =>
          clause.id === clauseId ? response.clause : clause,
        ),
      );
      setClauseResolution(null);
    } catch (error) {
      if (!(error instanceof StaleSessionError))
        setError(
          describeApiError(error, "No se pudo confirmar la cita propuesta."),
        );
    } finally {
      setBusy(false);
    }
  }
  async function submitBenefit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true);
    setError(null);
    try {
      await authorized(
        (token) =>
          insurance.addPolicyBenefit(
            policyId,
            {
              sourceContractDocumentId: String(
                form.get("sourceContractDocumentId") ?? "",
              ),
              benefitKey: String(form.get("benefitKey") ?? ""),
              name: String(form.get("name") ?? ""),
              selectionState: String(form.get("selectionState") ?? ""),
              plan: String(form.get("plan") ?? ""),
              ...(form.get("limitAmount") && {
                limitAmount: String(form.get("limitAmount")),
              }),
              ...(form.get("currency") && {
                currency: String(form.get("currency")),
              }),
              sourcePage: Number(form.get("sourcePage")),
              sourceQuote: String(form.get("sourceQuote") ?? ""),
            },
            token,
          ),
        { safeToRepeat: false },
      );
      formElement.reset();
      setBenefitResolution(null);
    } catch (error) {
      if (!(error instanceof StaleSessionError))
        setError(
          describeApiError(
            error,
            "No se pudo verificar la evidencia del beneficio.",
          ),
        );
    } finally {
      setBusy(false);
    }
  }
  async function showBenefits(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const asOf = String(new FormData(event.currentTarget).get("asOf") ?? "");
    setBusy(true);
    setError(null);
    try {
      setBenefitResolution(
        await authorized((token) =>
          insurance.resolvePolicyBenefits(policyId, asOf, token),
        ),
      );
    } catch (error) {
      if (!(error instanceof StaleSessionError))
        setError(
          describeApiError(
            error,
            "No se pudo resolver el contrato para esa fecha.",
          ),
        );
    } finally {
      setBusy(false);
    }
  }
  async function submitContractClause(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true);
    setError(null);
    try {
      const response = await authorized(
        (token) =>
          insurance.addPolicyContractClause(
            policyId,
            {
              sourceContractDocumentId: String(
                form.get("sourceContractDocumentId") ?? "",
              ),
              clauseKey: String(form.get("clauseKey") ?? ""),
              clauseType: String(form.get("clauseType") ?? ""),
              title: String(form.get("title") ?? ""),
              ...(form.get("sectionRef") && {
                sectionRef: String(form.get("sectionRef")),
              }),
              sourcePage: Number(form.get("sourcePage")),
              sourceQuote: String(form.get("sourceQuote") ?? ""),
              ...(form.get("effectiveFrom") && {
                effectiveFrom: String(form.get("effectiveFrom")),
              }),
              ...(form.get("effectiveTo") && {
                effectiveTo: String(form.get("effectiveTo")),
              }),
            },
            token,
          ),
        { safeToRepeat: false },
      );
      setContractClauses((current) => [...current, response.clause]);
      setClauseResolution(null);
      formElement.reset();
    } catch (error) {
      if (!(error instanceof StaleSessionError))
        setError(
          describeApiError(
            error,
            "No se pudo verificar la cita de la cláusula.",
          ),
        );
    } finally {
      setBusy(false);
    }
  }
  async function showContractClauses(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const asOf = String(
      new FormData(event.currentTarget).get("clauseAsOf") ?? "",
    );
    setBusy(true);
    setError(null);
    try {
      setClauseResolution(
        await authorized((token) =>
          insurance.resolvePolicyContractClauses(policyId, asOf, token),
        ),
      );
    } catch (error) {
      if (!(error instanceof StaleSessionError))
        setError(
          describeApiError(
            error,
            "No se pudo resolver la evidencia contractual.",
          ),
        );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="insurance-page">
      <Link to="/asegurado/polizas">← Mis pólizas</Link>
      {error && <Alert tone="error">{error}</Alert>}
      {(policyResource.error || !policy) && (
        <LoadState
          error={policyResource.error}
          label="Cargando póliza"
          onRetry={() => void policyResource.reload()}
        />
      )}
      {policy && (
        <>
          <header className="insurance-page__heading">
            <div>
              <p className="private-portal__eyebrow">
                {TYPES[policy.policyType]}
              </p>
              <h1>
                {policy.insurerName ||
                  documentData?.insurer?.value ||
                  "No consta en el documento"}
              </h1>
              <p>
                {"N\u00famero "}
                {documentData?.policyNumber?.value ||
                  policy.policyNumberMasked ||
                  "No consta en el documento"}{" "}
                · {policy.status === "active" ? "Vigente" : "Registrada"}
              </p>
              <p>
                {policy.productName ||
                  documentData?.product?.value ||
                  "No consta en el documento"}
              </p>
              <p>
                Vigencia:{" "}
                {policy.startDate || policy.endDate
                  ? `${policy.startDate ? formatDate(policy.startDate) : "No consta"} · ${policy.endDate ? formatDate(policy.endDate) : "No consta"}`
                  : documentData?.validity?.value ||
                    "No consta en el documento"}
                {policy.renewalDate
                  ? ` · Renovación ${formatDate(policy.renewalDate)}`
                  : ""}
              </p>
            </div>
            <Link
              className="ds-button ds-button--primary"
              to={`/asegurado/polizas/${policy.id}/analisis${currentVersionId ? `?versionId=${encodeURIComponent(currentVersionId)}` : ""}`}
            >
              Ver resumen de mi póliza
            </Link>
          </header>
          <PolicyInsurerLink
            policy={policy}
            onChanged={() => policyResource.reload()}
          />
          {policy.currentVersion?.status === "pending_review" && (
            <Alert tone="warning" title="Confirme el documento">
              Para completar el registro de esta póliza, confirme la versión
              actual.{" "}
              <Button
                type="button"
                variant="secondary"
                onClick={() => void confirm(policy.currentVersion!.id)}
                disabled={busy}
              >
                Confirmar documento
              </Button>
            </Alert>
          )}
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setAdvancedOpen(true);
              focusDocuments.current = true;
            }}
          >
            Agregar documento
          </Button>
          <Card>
            <h2>Información de la póliza</h2>
            <dl className="insurance-details">
              <dt>Vigencia</dt>
              <dd>
                {policy.startDate
                  ? formatDate(policy.startDate)
                  : documentData?.validity?.value ||
                    "No consta en el documento"}
              </dd>
              {policy.renewalDate && (
                <>
                  <dt>Renovación</dt>
                  <dd>{formatDate(policy.renewalDate)}</dd>
                </>
              )}
              <dt>Prima</dt>
              <dd>
                {documentData?.premium?.value ||
                  (policy.premiumAmount
                    ? formatMoney(policy.premiumAmount, policy.currency)
                    : "No indicada")}
              </dd>
            </dl>
          </Card>
          <details
            open={advancedOpen}
            onToggle={(event) => setAdvancedOpen(event.currentTarget.open)}
          >
            <summary>Opciones avanzadas</summary>
            <div className="insurance-advanced">
              <Card>
                <h2>Versiones del documento original</h2>
                <ol className="insurance-list">
                  {policy.versions.map((version) => (
                    <li key={version.id}>
                      <div>
                        <strong>Versión {version.versionNumber}</strong>
                        <p>
                          Vigencia:{" "}
                          {version.effectiveFrom
                            ? formatDate(version.effectiveFrom)
                            : "No indicada"}{" "}
                          ·{" "}
                          {version.status === "active"
                            ? "Confirmada"
                            : version.status === "superseded"
                              ? "Anterior"
                              : "Pendiente de revisión"}
                        </p>
                        <p>
                          SHA-256: <code>{version.document.sha256}</code>
                        </p>
                      </div>
                      <div className="insurance-actions">
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => setViewing(version.id)}
                        >
                          Ver PDF
                        </Button>
                        {version.status === "pending_review" && (
                          <Button
                            type="button"
                            onClick={() => void confirm(version.id)}
                            disabled={busy}
                          >
                            Confirmar versión
                          </Button>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              </Card>
              <Card>
                <h2 id="advanced-documents">Expediente contractual</h2>
                <p>
                  Los documentos originales se conservan. La clasificación y las
                  fechas declaradas requieren confirmación; un PDF general no
                  acredita beneficios contratados.
                </p>
                <ul className="insurance-list">
                  {(policy.contractDocuments ?? []).map((entry) => (
                    <li key={entry.id}>
                      <strong>
                        {entry.documentType === "unclassified"
                          ? "Documento anterior sin clasificar"
                          : entry.documentType.replaceAll("_", " ")}
                      </strong>
                      <p>
                        {entry.document.filename} ·{" "}
                        {entry.confirmationStatus === "confirmed"
                          ? "Confirmado"
                          : "Sin confirmar"}
                      </p>
                      <p>
                        Vigencia declarada: {entry.effectiveFrom ?? "No consta"}{" "}
                        – {entry.effectiveTo ?? "No consta"}
                      </p>
                      <p>
                        SHA-256: <code>{entry.document.sha256}</code>
                      </p>
                      {entry.documentType !== "unclassified" && (
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => void analyzeContractDocument(entry.id)}
                          disabled={busy}
                        >
                          Analizar texto extraíble
                        </Button>
                      )}
                      {entry.documentType !== "unclassified" &&
                        entry.confirmationStatus !== "confirmed" && (
                          <form
                            onSubmit={(event) =>
                              void confirmContractSource(event, entry.id)
                            }
                          >
                            <FormField
                              label={`Página de evidencia de ${entry.document.filename}`}
                              name="pageNumber"
                              type="number"
                              min="1"
                              required
                            />
                            <FormField
                              label={`Cita literal de ${entry.document.filename}`}
                              name="quote"
                              required
                            />
                            <Button type="submit" disabled={busy}>
                              Confirmar revisión del titular
                            </Button>
                          </form>
                        )}
                    </li>
                  ))}
                </ul>
                <form
                  className="insurance-form"
                  onSubmit={(event) => void submitContractDocument(event)}
                >
                  <label htmlFor="contract-document-type">
                    Tipo de documento
                  </label>
                  <select
                    id="contract-document-type"
                    name="documentType"
                    required
                  >
                    <option value="general_conditions">
                      Condiciones generales
                    </option>
                    <option value="particular_conditions">
                      Condiciones particulares
                    </option>
                    <option value="individual_certificate">
                      Certificado individual
                    </option>
                    <option value="contracted_benefits">
                      Tabla de beneficios contratados
                    </option>
                    <option value="policy_schedule">Carátula de póliza</option>
                    <option value="addendum">Adenda</option>
                    <option value="endorsement">Endoso</option>
                    <option value="renewal">Renovación</option>
                    <option value="annex">Anexo</option>
                    <option value="supplement">Documento complementario</option>
                  </select>
                  <FormField
                    label="Vigencia inicial declarada"
                    name="effectiveFrom"
                    type="date"
                  />
                  <FormField
                    label="Vigencia final declarada"
                    name="effectiveTo"
                    type="date"
                  />
                  <PdfFilePicker name="file" />
                  <Button type="submit" disabled={busy}>
                    Agregar documento contractual
                  </Button>
                </form>
              </Card>
              <Card>
                <h2>Cláusulas contractuales verificables</h2>
                <p>
                  SegurIA compara en una sola revisión los documentos que usted
                  clasificó y confirmó, dentro del límite de lectura. Revise
                  cada propuesta y confírmela antes de usarla. No lee imágenes
                  escaneadas y no determina la cobertura oficial.
                </p>
                {contractAnalysisNotice && (
                  <Alert tone="success">{contractAnalysisNotice}</Alert>
                )}
                <Button
                  type="button"
                  onClick={() => void analyzeContractExpedient()}
                  disabled={busy}
                >
                  Analizar expediente confirmado
                </Button>
                {contractClauses.length > 0 && (
                  <ul className="insurance-list">
                    {contractClauses.map((clause) => (
                      <li key={clause.id}>
                        <strong>{clause.title}</strong> ·{" "}
                        {clause.clauseType.replaceAll("_", " ")} · página{" "}
                        {clause.sourcePage}
                        <p>
                          {clause.evidenceStatus === "literal_verified"
                            ? "Cita verificada"
                            : "Pendiente de revisión humana"}
                        </p>
                        <p>{clause.sourceQuote}</p>
                        {clause.sourceType === "policy_reader" &&
                          clause.evidenceStatus === "needs_review" && (
                            <Button
                              type="button"
                              onClick={() =>
                                void confirmReaderClause(clause.id)
                              }
                              disabled={busy}
                            >
                              Verificar cita y confirmar
                            </Button>
                          )}
                      </li>
                    ))}
                  </ul>
                )}
                <form
                  className="insurance-form"
                  onSubmit={(event) => void submitContractClause(event)}
                >
                  <label htmlFor="clause-source">Documento fuente</label>
                  <select
                    id="clause-source"
                    name="sourceContractDocumentId"
                    required
                  >
                    <option value="">Seleccione un PDF</option>
                    {(policy.contractDocuments ?? []).map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.document.filename}
                      </option>
                    ))}
                  </select>
                  <FormField
                    label="Clave de cláusula"
                    name="clauseKey"
                    required
                  />
                  <label htmlFor="clause-type">Tipo de cláusula</label>
                  <select id="clause-type" name="clauseType" required>
                    {[
                      "coverage",
                      "exclusion",
                      "exception",
                      "requirement",
                      "waiting_period",
                      "territorial_restriction",
                      "special_condition",
                      "network_condition",
                      "definition",
                      "procedure",
                      "limit",
                      "sublimit",
                      "deductible",
                      "copay",
                    ].map((type) => (
                      <option key={type} value={type}>
                        {type.replaceAll("_", " ")}
                      </option>
                    ))}
                  </select>
                  <FormField label="Título" name="title" required />
                  <FormField label="Sección o cláusula" name="sectionRef" />
                  <FormField
                    label="Página"
                    name="sourcePage"
                    type="number"
                    min="1"
                    required
                  />
                  <FormField label="Cita literal" name="sourceQuote" required />
                  <FormField
                    label="Vigencia inicial de la cláusula"
                    name="effectiveFrom"
                    type="date"
                  />
                  <FormField
                    label="Vigencia final de la cláusula"
                    name="effectiveTo"
                    type="date"
                  />
                  <Button type="submit" disabled={busy}>
                    Registrar cláusula verificable
                  </Button>
                </form>
                <form onSubmit={(event) => void showContractClauses(event)}>
                  <FormField
                    label="Fecha del incidente o servicio para resolver cláusulas"
                    name="clauseAsOf"
                    type="date"
                    required
                  />
                  <Button type="submit" disabled={busy}>
                    Consultar cláusulas para la fecha
                  </Button>
                </form>
                {clauseResolution && (
                  <div>
                    <p>
                      Estado de fuentes: {clauseResolution.sources.status}. No
                      es una decisión oficial de cobertura.
                    </p>
                    {clauseResolution.clauses.map((entry) => (
                      <p key={entry.clauseKey}>
                        {entry.clauseKey}:{" "}
                        {entry.status === "documented"
                          ? entry.effective
                              .map(
                                (clause) =>
                                  `${clause.title} (p. ${clause.sourcePage})`,
                              )
                              .join(", ")
                          : entry.status === "conflict"
                            ? "Fuentes en conflicto"
                            : "Evidencia insuficiente"}
                        .
                      </p>
                    ))}
                  </div>
                )}
              </Card>
              <Card>
                <h2>Beneficios y opciones documentadas</h2>
                <p>
                  Registre solo cifras que aparezcan literalmente en el PDF. Una
                  opción general no se muestra como beneficio contratado.
                </p>
                <form
                  className="insurance-form"
                  onSubmit={(event) => void submitBenefit(event)}
                >
                  <label htmlFor="benefit-source">Documento fuente</label>
                  <select
                    id="benefit-source"
                    name="sourceContractDocumentId"
                    required
                  >
                    <option value="">Seleccione un PDF</option>
                    {(policy.contractDocuments ?? []).map((entry) => (
                      <option key={entry.id} value={entry.id}>
                        {entry.document.filename}
                      </option>
                    ))}
                  </select>
                  <FormField
                    label="Clave del beneficio"
                    name="benefitKey"
                    required
                  />
                  <FormField
                    label="Nombre del beneficio"
                    name="name"
                    required
                  />
                  <label htmlFor="benefit-state">Estado según la fuente</label>
                  <select id="benefit-state" name="selectionState" required>
                    <option value="offered">Opción ofrecida</option>
                    <option value="selected">Opción seleccionada</option>
                    <option value="contracted">
                      Beneficio contratado según documento individual
                    </option>
                    <option value="not_contracted">
                      No contratado según documento
                    </option>
                    <option value="unknown">No consta</option>
                  </select>
                  <FormField label="Plan" name="plan" />
                  <FormField
                    label="Límite literal"
                    name="limitAmount"
                    type="number"
                    min="0"
                    step="0.01"
                  />
                  <label htmlFor="benefit-currency">Moneda</label>
                  <select id="benefit-currency" name="currency">
                    <option value="">No consta</option>
                    <option value="CRC">CRC</option>
                    <option value="USD">USD</option>
                  </select>
                  <FormField
                    label="Página del beneficio"
                    name="sourcePage"
                    type="number"
                    min="1"
                    required
                  />
                  <FormField
                    label="Cita literal del beneficio"
                    name="sourceQuote"
                    required
                  />
                  <Button type="submit" disabled={busy}>
                    Registrar evidencia de beneficio
                  </Button>
                </form>
                <form onSubmit={(event) => void showBenefits(event)}>
                  <FormField
                    label="Fecha del incidente o servicio"
                    name="asOf"
                    type="date"
                    required
                  />
                  <Button type="submit" disabled={busy}>
                    Consultar beneficios para la fecha
                  </Button>
                </form>
                {benefitResolution && (
                  <div>
                    <p>
                      Estado de fuentes: {benefitResolution.sources.status}. La
                      cobertura oficial no se determina aquí.
                    </p>
                    {benefitResolution.benefits.map((entry) => (
                      <p key={entry.benefitKey}>
                        {entry.benefitKey}:{" "}
                        {entry.status === "contracted_documented"
                          ? `Contratado según documento: ${entry.contracted?.limitAmount ?? "sin límite indicado"}`
                          : entry.status === "conflict"
                            ? "Fuentes en conflicto"
                            : "Contratación no acreditada"}
                        . Opciones ofrecidas: {entry.offered.length}.
                      </p>
                    ))}
                  </div>
                )}
              </Card>
              <Card>
                <h2 id="nueva-version" tabIndex={-1}>
                  Agregar una nueva versión
                </h2>
                <p>
                  La versión anterior se conserva como evidencia y no se
                  reemplaza.
                </p>
                <form
                  className="insurance-form"
                  onSubmit={(event) => void submitVersion(event)}
                >
                  <FormField
                    label="Fecha de vigencia"
                    name="effectiveFrom"
                    type="date"
                    required
                  />
                  <PdfFilePicker
                    label="PDF original"
                    required
                    status={busy ? "saving" : saved ? "saved" : "idle"}
                    onFileChange={() => setSaved(false)}
                  />
                  <Button className="pdf-submit" type="submit" disabled={busy}>
                    {busy ? "Cargando…" : "Agregar versión"}
                  </Button>
                </form>
              </Card>
              {viewing && (
                <PdfViewer
                  title="Póliza"
                  filename="Póliza"
                  dialogLabel="Vista del PDF original"
                  loadBlob={() =>
                    authorized((token) =>
                      insurance.downloadPolicyVersion(policyId, viewing, token),
                    )
                  }
                  onClose={() => setViewing(null)}
                />
              )}
            </div>
          </details>
        </>
      )}
    </div>
  );
}
