import { useState, type FormEvent } from "react";
import { Alert, Button, Card, FormField } from "../../components/design-system";
import LoadState from "../../components/intelligence/LoadState";
import PdfFilePicker from "../../components/pdf/PdfFilePicker";
import PdfViewer from "../../components/pdf/PdfViewer";
import ProductEditor from "../../components/private/ProductEditor";
import { useAuth } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import {
  describeApiError,
  describeUploadError,
} from "../../services/apiErrors";
import * as insurance from "../../services/insuranceService";
import { listCatalog } from "../../services/catalogService";
import { useResource } from "../../hooks/useResource";
import { formatDate } from "../../utils/format";

const TYPE_LABELS: Record<insurance.PolicyType, string> = {
  medical: "Médico",
  auto: "Automóvil",
  life: "Vida",
  travel: "Viaje",
  home: "Hogar",
};

const loadProducts = (token: string) => insurance.listInsuranceProducts(token);
const loadCategories = (token: string) =>
  listCatalog(token, "product_category");

export default function InsuranceProductsPage() {
  const { authorized } = useAuth();
  const productsResource = useResource(
    loadProducts,
    "No pudimos cargar los productos de su organización.",
  );
  const products = productsResource.data?.products;
  const categories = useResource(
    loadCategories,
    "No pudimos cargar las categorías de producto.",
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploadState, setUploadState] = useState<{
    productId: string;
    status: "saving" | "saved";
  } | null>(null);
  const [viewing, setViewing] = useState<{
    productId: string;
    versionId: string;
  } | null>(null);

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
              ...(data.get("categoryItemId") && {
                categoryItemId: String(data.get("categoryItemId")),
              }),
            },
            token,
          ),
        { safeToRepeat: false },
      );
      formElement.reset();
      await productsResource.reload();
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
    setUploadState({ productId, status: "saving" });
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
      setUploadState({ productId, status: "saved" });
      await productsResource.reload();
    } catch (e) {
      setUploadState(null);
      if (!(e instanceof StaleSessionError))
        setError(describeUploadError(e, "No pudimos cargar las condiciones."));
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
      await productsResource.reload();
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
          <label>
            Categoría (opcional)
            <select
              name="categoryItemId"
              defaultValue=""
              aria-describedby="product-category-help"
            >
              <option value="">Sin categoría</option>
              {categories.data?.items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <small id="product-category-help">
            {categories.error ??
              (categories.data?.items.length === 0
                ? "Aún no hay categorías. Puede crearlas en Catálogos."
                : "Las categorías se administran en Catálogos.")}
          </small>
          <Button type="submit" disabled={busy}>
            {busy ? "Guardando…" : "Crear producto"}
          </Button>
        </form>
      </Card>
      <section aria-labelledby="products-title">
        <h2 id="products-title">Productos de la organización</h2>
        {(productsResource.error || !products) && (
          <LoadState
            error={productsResource.error}
            label="Cargando productos"
            onRetry={() => void productsResource.reload()}
          />
        )}
        {!products ? null : products.length === 0 ? (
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
                    {product.category && (
                      <p>Categoría: {product.category.label}</p>
                    )}
                    <p>
                      Código {product.productCode} ·{" "}
                      {product.isActive ? "Activo" : "Inactivo"}
                    </p>
                    <ProductEditor
                      product={product}
                      categories={categories.data?.items}
                      categoriesError={categories.error}
                      onRetryCategories={() => void categories.reload()}
                      onSaved={() => void productsResource.reload()}
                    />
                    <h4>Versiones de condiciones</h4>
                    {product.termsVersions.length === 0 ? (
                      <p>No hay condiciones publicadas.</p>
                    ) : (
                      <ol>
                        {product.termsVersions.map((version) => (
                          <li key={version.id}>
                            Versión {version.versionNumber} · vigencia{" "}
                            {formatDate(version.effectiveFrom)} ·{" "}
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
                                setViewing({
                                  productId: product.id,
                                  versionId: version.id,
                                })
                              }
                            >
                              Ver PDF
                            </Button>{" "}
                            {version.status === "draft" && product.isActive && (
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
                  {product.isActive ? (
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
                      <PdfFilePicker
                        label="PDF institucional"
                        required
                        status={
                          uploadState?.productId === product.id
                            ? uploadState.status
                            : "idle"
                        }
                        onFileChange={() => setUploadState(null)}
                      />
                      <Button
                        className="pdf-submit"
                        type="submit"
                        disabled={busy}
                      >
                        Agregar versión
                      </Button>
                    </form>
                  ) : (
                    <p className="ds-note">
                      Producto inactivo: reactívelo para agregar o publicar
                      condiciones.
                    </p>
                  )}
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>
      {viewing && (
        <PdfViewer
          title="Condiciones institucionales"
          filename="Condiciones institucionales"
          dialogLabel="Condiciones del producto"
          loadBlob={() =>
            authorized((token) =>
              insurance.downloadProductTerms(
                viewing.productId,
                viewing.versionId,
                token,
              ),
            )
          }
          onClose={() => setViewing(null)}
        />
      )}
    </div>
  );
}
