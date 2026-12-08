import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link, useParams } from "react-router-dom";
import {
  Alert,
  Button,
  Card,
  FormField,
  Spinner,
} from "../../components/design-system";
import { useAuth } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import { describeApiError } from "../../services/apiErrors";
import * as insurance from "../../services/insuranceService";

const TYPES: Record<insurance.PolicyType, string> = {
  medical: "Médico",
  auto: "Automóvil",
  life: "Vida",
  travel: "Viaje",
  home: "Hogar",
};

export function PoliciesPage() {
  const { authorized } = useAuth();
  const [policies, setPolicies] = useState<insurance.PolicySummary[] | null>(
    null,
  );
  const [products, setProducts] = useState<insurance.InsuranceProductSummary[]>(
    [],
  );
  const [policyType, setPolicyType] = useState<insurance.PolicyType>("medical");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  const load = useCallback(async () => {
    setError(null);
    try {
      const result = await authorized(async (token) => {
        const [policyResult, productResult] = await Promise.all([
          insurance.listPolicies(token),
          insurance.listInsuranceProducts(token),
        ]);
        return { policyResult, productResult };
      });
      if (mounted.current) {
        setPolicies(result.policyResult.policies);
        setProducts(result.productResult.products);
      }
    } catch (e) {
      if (mounted.current && !(e instanceof StaleSessionError)) {
        setError(describeApiError(e, "No pudimos cargar sus pólizas."));
        setPolicies((current) => current ?? []);
      }
    }
  }, [authorized]);
  useEffect(() => {
    mounted.current = true;
    void Promise.resolve().then(() => load());
    return () => {
      mounted.current = false;
    };
  }, [load]);
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const file = (
      formElement.elements.namedItem("file") as HTMLInputElement | null
    )?.files?.[0];
    if (!file || file.size === 0) {
      setError("Seleccione el PDF original de su póliza.");
      return;
    }
    const input: insurance.PolicyInput = {
      policyType: form.get("policyType") as insurance.PolicyType,
      policyNumber: String(form.get("policyNumber") ?? ""),
      ...(form.get("insuranceProductId") && {
        insuranceProductId: String(form.get("insuranceProductId")),
        insurerOrganizationId: products.find(
          (product) => product.id === form.get("insuranceProductId"),
        )?.organizationId,
      }),
      startDate: String(form.get("startDate") ?? ""),
      endDate: String(form.get("endDate") ?? ""),
      renewalDate: String(form.get("renewalDate") ?? ""),
      notes: String(form.get("notes") ?? ""),
    };
    setBusy(true);
    setError(null);
    try {
      await authorized((token) => insurance.createPolicy(input, file, token), {
        safeToRepeat: false,
      });
      formElement.reset();
      await load();
    } catch (e) {
      if (!(e instanceof StaleSessionError))
        setError(
          describeApiError(
            e,
            "No pudimos registrar la póliza. Revise los datos y el PDF.",
          ),
        );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="insurance-page">
      <header className="insurance-page__heading">
        <div>
          <p className="private-portal__eyebrow">Su espacio de asegurado</p>
          <h1>Mis pólizas</h1>
          <p>
            Consulte sus pólizas y conserve cada documento original con su
            historial de versiones.
          </p>
        </div>
        <Link
          className="ds-button ds-button--primary"
          to="/asegurado/documentos"
        >
          Mis documentos
        </Link>
      </header>
      {error && <Alert tone="error">{error}</Alert>}
      <Card>
        <h2>Registrar una póliza</h2>
        <p>
          El documento original se guarda de forma privada. Puede cargar PDF de
          hasta 15 MB.
        </p>
        <form
          className="insurance-form"
          onSubmit={(event) => void create(event)}
        >
          <label>
            Tipo de seguro
            <select
              name="policyType"
              required
              value={policyType}
              onChange={(event) =>
                setPolicyType(event.target.value as insurance.PolicyType)
              }
            >
              {Object.entries(TYPES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Producto asegurador (opcional)
            <select name="insuranceProductId" defaultValue="">
              <option value="">Sin producto registrado</option>
              {products
                .filter((product) => product.policyType === policyType)
                .map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.organizationName} · {product.name}
                  </option>
                ))}
            </select>
          </label>
          <FormField
            label="Número de póliza"
            name="policyNumber"
            required
            minLength={3}
            maxLength={100}
            autoComplete="off"
          />
          <FormField label="Fecha de inicio" name="startDate" type="date" />
          <FormField label="Fecha de vencimiento" name="endDate" type="date" />
          <FormField
            label="Próxima renovación"
            name="renewalDate"
            type="date"
          />
          <label className="insurance-form__file">
            PDF original
            <input
              name="file"
              type="file"
              accept="application/pdf,.pdf"
              required
            />
          </label>
          <Button type="submit" disabled={busy}>
            {busy ? "Guardando…" : "Guardar póliza"}
          </Button>
        </form>
      </Card>
      <section aria-labelledby="policy-list-title">
        <h2 id="policy-list-title">Pólizas registradas</h2>
        {policies === null ? (
          <Spinner label="Cargando pólizas" />
        ) : policies.length === 0 ? (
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
                    <p>{policy.insurerName ?? "Aseguradora no especificada"}</p>
                    <p>
                      Versión {policy.currentVersion?.versionNumber ?? 1} ·{" "}
                      {policy.status === "active"
                        ? "Vigente"
                        : policy.status === "needs_review"
                          ? "Requiere revisión"
                          : "Pendiente de confirmar"}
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
                      Analizar con IA
                    </Link>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function PolicyDetailPage() {
  const { policyId = "" } = useParams();
  const { authorized } = useAuth();
  const [policy, setPolicy] = useState<insurance.PolicyDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const mounted = useRef(true);
  const load = useCallback(async () => {
    try {
      const result = await authorized((token) =>
        insurance.getPolicy(policyId, token),
      );
      if (mounted.current) setPolicy(result.policy);
    } catch (e) {
      if (mounted.current && !(e instanceof StaleSessionError)) {
        setError(describeApiError(e, "No pudimos cargar esta póliza."));
      }
    }
  }, [authorized, policyId]);
  useEffect(() => {
    mounted.current = true;
    void Promise.resolve().then(() => load());
    return () => {
      mounted.current = false;
    };
  }, [load]);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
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
    try {
      await authorized(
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
      await load();
    } catch (e) {
      if (!(e instanceof StaleSessionError))
        setError(describeApiError(e, "No pudimos agregar la versión."));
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
      await load();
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
  async function showPdf(version: insurance.PolicyVersion) {
    setBusy(true);
    setError(null);
    try {
      const blob = await authorized((token) =>
        insurance.downloadPolicyVersion(policyId, version.id, token),
      );
      setPreview(URL.createObjectURL(blob));
    } catch (e) {
      if (!(e instanceof StaleSessionError))
        setError(describeApiError(e, "No pudimos abrir el documento."));
    } finally {
      setBusy(false);
    }
  }
  if (!policy && !error) return <Spinner label="Cargando póliza" />;
  return (
    <div className="insurance-page">
      <Link to="/asegurado/polizas">← Mis pólizas</Link>
      {error && <Alert tone="error">{error}</Alert>}
      {policy && (
        <>
          <header className="insurance-page__heading">
            <div>
              <p className="private-portal__eyebrow">
                {TYPES[policy.policyType]}
              </p>
              <h1>{policy.insurerName ?? "Póliza"}</h1>
              <p>
                Número {policy.policyNumber} ·{" "}
                {policy.status === "active" ? "Vigente" : "Pendiente"}
              </p>
            </div>
            <Link
              className="ds-button ds-button--secondary"
              to={`/asegurado/polizas/${policy.id}/analisis`}
            >
              Analizar con IA
            </Link>
          </header>
          <Card>
            <h2>Información de la póliza</h2>
            <dl className="insurance-details">
              <dt>Inicio</dt>
              <dd>{policy.startDate || "No indicado"}</dd>
              <dt>Vencimiento</dt>
              <dd>{policy.endDate || "No indicado"}</dd>
              <dt>Renovación</dt>
              <dd>{policy.renewalDate || "No indicada"}</dd>
              <dt>Prima</dt>
              <dd>
                {policy.premiumAmount
                  ? `${policy.currency ?? ""} ${policy.premiumAmount}`
                  : "No indicada"}
              </dd>
            </dl>
          </Card>
          <Card>
            <h2>Versiones del documento original</h2>
            <ol className="insurance-list">
              {policy.versions.map((version) => (
                <li key={version.id}>
                  <div>
                    <strong>Versión {version.versionNumber}</strong>
                    <p>
                      Vigencia: {version.effectiveFrom} ·{" "}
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
                      onClick={() => void showPdf(version)}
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
            <h2>Agregar una nueva versión</h2>
            <p>
              La versión anterior se conserva como evidencia y no se reemplaza.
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
              <label className="insurance-form__file">
                PDF original
                <input
                  name="file"
                  type="file"
                  accept="application/pdf,.pdf"
                  required
                />
              </label>
              <Button type="submit" disabled={busy}>
                {busy ? "Cargando…" : "Agregar versión"}
              </Button>
            </form>
          </Card>
          {preview && (
            <div
              className="insurance-viewer"
              role="dialog"
              aria-modal="true"
              aria-label="Vista del PDF original"
            >
              <div>
                <h2>Documento original</h2>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    URL.revokeObjectURL(preview);
                    setPreview(null);
                  }}
                >
                  Cerrar vista
                </Button>
              </div>
              <iframe
                title="Vista del documento PDF original"
                src={preview}
                sandbox="allow-scripts"
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}
