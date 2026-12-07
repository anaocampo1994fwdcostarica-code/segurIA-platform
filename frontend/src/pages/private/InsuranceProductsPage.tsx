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
import { useAuth } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import { describeApiError } from "../../services/apiErrors";
import * as insurance from "../../services/insuranceService";

const TYPE_LABELS: Record<insurance.PolicyType, string> = {
  medical: "Médico",
  auto: "Automóvil",
  life: "Vida",
  travel: "Viaje",
  home: "Hogar",
};

export default function InsuranceProductsPage() {
  const { authorized } = useAuth();
  const [products, setProducts] = useState<
    insurance.InsuranceProductSummary[] | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const mounted = useRef(true);
  const load = useCallback(async () => {
    try {
      const result = await authorized((token) =>
        insurance.listInsuranceProducts(token),
      );
      if (mounted.current) setProducts(result.products);
    } catch (e) {
      if (mounted.current && !(e instanceof StaleSessionError)) {
        setError(
          describeApiError(
            e,
            "No pudimos cargar los productos de su organización.",
          ),
        );
        setProducts((current) => current ?? []);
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
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  async function createProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const data = new FormData(formElement);
    setBusy(true);
    setError(null);
    try {
      await authorized(
        (token) =>
          insurance.createInsuranceProduct(
            {
              policyType: data.get("policyType") as insurance.PolicyType,
              name: String(data.get("name") ?? ""),
              productCode: String(data.get("productCode") ?? ""),
            },
            token,
          ),
        { safeToRepeat: false },
      );
      formElement.reset();
      await load();
    } catch (e) {
      if (!(e instanceof StaleSessionError))
        setError(describeApiError(e, "No pudimos crear el producto."));
    } finally {
      setBusy(false);
    }
  }
  async function addTerms(
    event: FormEvent<HTMLFormElement>,
    productId: string,
  ) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const data = new FormData(formElement);
    const file = (
      formElement.elements.namedItem("file") as HTMLInputElement | null
    )?.files?.[0];
    if (!file) {
      setError("Seleccione el PDF institucional de condiciones.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await authorized(
        (token) =>
          insurance.addProductTerms(
            productId,
            String(data.get("effectiveFrom") ?? ""),
            file,
            token,
          ),
        { safeToRepeat: false },
      );
      formElement.reset();
      await load();
    } catch (e) {
      if (!(e instanceof StaleSessionError))
        setError(describeApiError(e, "No pudimos cargar las condiciones."));
    } finally {
      setBusy(false);
    }
  }
  async function publish(productId: string, versionId: string) {
    setBusy(true);
    setError(null);
    try {
      await authorized(
        (token) => insurance.publishProductTerms(productId, versionId, token),
        { safeToRepeat: false },
      );
      await load();
    } catch (e) {
      if (!(e instanceof StaleSessionError))
        setError(
          describeApiError(
            e,
            "No se pudo publicar esta versión. Los PDF sin texto requieren revisión.",
          ),
        );
    } finally {
      setBusy(false);
    }
  }
  async function viewTerms(productId: string, versionId: string) {
    setBusy(true);
    setError(null);
    try {
      const blob = await authorized((token) =>
        insurance.downloadProductTerms(productId, versionId, token),
      );
      setPreview(URL.createObjectURL(blob));
    } catch (e) {
      if (!(e instanceof StaleSessionError))
        setError(describeApiError(e, "No pudimos abrir las condiciones."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="insurance-page">
      <p className="private-portal__eyebrow">Portal de aseguradora</p>
      <h1>Productos y condiciones</h1>
      <p>
        Administre productos de su organización y publique versiones
        institucionales con texto extraíble.
      </p>
      {error && <Alert tone="error">{error}</Alert>}
      <Card>
        <h2>Crear producto asegurador</h2>
        <form
          className="insurance-form"
          onSubmit={(event) => void createProduct(event)}
        >
          <label>
            Tipo de seguro
            <select name="policyType" required defaultValue="medical">
              {Object.entries(TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <FormField
            label="Nombre del producto"
            name="name"
            minLength={2}
            maxLength={150}
            required
          />
          <FormField
            label="Código del producto"
            name="productCode"
            maxLength={60}
            required
          />
          <Button type="submit" disabled={busy}>
            {busy ? "Guardando…" : "Crear producto"}
          </Button>
        </form>
      </Card>
      <section aria-labelledby="products-title">
        <h2 id="products-title">Productos de la organización</h2>
        {products === null ? (
          <Spinner label="Cargando productos" />
        ) : products.length === 0 ? (
          <Card>
            <p>Aún no hay productos.</p>
          </Card>
        ) : (
          <ul className="insurance-list">
            {products.map((product) => (
              <li key={product.id}>
                <Card>
                  <div>
                    <span className="insurance-tag">
                      {TYPE_LABELS[product.policyType]}
                    </span>
                    <h3>{product.name}</h3>
                    <p>
                      Código {product.productCode} ·{" "}
                      {product.isActive ? "Activo" : "Inactivo"}
                    </p>
                    <h4>Versiones de condiciones</h4>
                    {product.termsVersions.length === 0 ? (
                      <p>No hay condiciones publicadas.</p>
                    ) : (
                      <ol>
                        {product.termsVersions.map((version) => (
                          <li key={version.id}>
                            Versión {version.versionNumber} · vigencia{" "}
                            {version.effectiveFrom} ·{" "}
                            {version.status === "active"
                              ? "Publicada"
                              : version.status === "draft"
                                ? "Borrador"
                                : "Anterior"}{" "}
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() =>
                                void viewTerms(product.id, version.id)
                              }
                            >
                              Ver PDF
                            </Button>{" "}
                            {version.status === "draft" && (
                              <Button
                                type="button"
                                size="sm"
                                disabled={busy}
                                onClick={() =>
                                  void publish(product.id, version.id)
                                }
                              >
                                Publicar
                              </Button>
                            )}
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                  <form
                    className="insurance-form"
                    onSubmit={(event) => void addTerms(event, product.id)}
                  >
                    <FormField
                      label="Vigencia de condiciones"
                      name="effectiveFrom"
                      type="date"
                      required
                    />
                    <label className="insurance-form__file">
                      PDF institucional
                      <input
                        name="file"
                        type="file"
                        accept="application/pdf,.pdf"
                        required
                      />
                    </label>
                    <Button type="submit" disabled={busy}>
                      Agregar versión
                    </Button>
                  </form>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>
      {preview && (
        <div
          className="insurance-viewer"
          role="dialog"
          aria-modal="true"
          aria-label="Condiciones del producto"
        >
          <div>
            <h2>Condiciones institucionales</h2>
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
            title="Vista de condiciones institucionales"
            src={preview}
            sandbox="allow-scripts"
          />
        </div>
      )}
    </div>
  );
}
