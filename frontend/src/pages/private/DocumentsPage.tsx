import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Alert, Button, Card, Spinner } from "../../components/design-system";
import { useAuth } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import { describeApiError } from "../../services/apiErrors";
import * as insurance from "../../services/insuranceService";

export default function DocumentsPage() {
  const { authorized, user } = useAuth();
  const institutional = user?.role === "insurer_manager";
  const [documents, setDocuments] = useState<
    insurance.ManagedDocument[] | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const mounted = useRef(true);
  const load = useCallback(async () => {
    try {
      const result = await authorized((token) =>
        insurance.listDocuments(token),
      );
      if (mounted.current) setDocuments(result.documents);
    } catch (e) {
      if (mounted.current && !(e instanceof StaleSessionError)) {
        setError(describeApiError(e, "No pudimos cargar sus documentos."));
        setDocuments((current) => current ?? []);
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
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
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
          insurance.uploadPrivateDocument(
            institutional ? "institutional" : "personal_private",
            file,
            token,
          ),
        { safeToRepeat: false },
      );
      formElement.reset();
      await load();
    } catch (e) {
      if (!(e instanceof StaleSessionError))
        setError(describeApiError(e, "No pudimos guardar el documento."));
    } finally {
      setBusy(false);
    }
  }
  async function open(id: string) {
    setBusy(true);
    setError(null);
    try {
      const blob = await authorized((token) =>
        insurance.downloadDocument(id, token),
      );
      setPreview(URL.createObjectURL(blob));
    } catch (e) {
      if (!(e instanceof StaleSessionError))
        setError(describeApiError(e, "No pudimos abrir el documento."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="insurance-page">
      <p className="private-portal__eyebrow">
        {institutional ? "Portal de aseguradora" : "Su espacio de asegurado"}
      </p>
      <h1>{institutional ? "Documentos institucionales" : "Mis documentos"}</h1>
      <p>
        {institutional
          ? "Gestione los PDF de su organización activa. No puede consultar documentos privados de asegurados."
          : "Los documentos personales son privados y solo usted puede consultarlos."}
      </p>
      {error && <Alert tone="error">{error}</Alert>}
      <Card>
        <h2>
          {institutional
            ? "Agregar documento institucional"
            : "Agregar documento personal"}
        </h2>
        <form
          className="insurance-form"
          onSubmit={(event) => void submit(event)}
        >
          <label className="insurance-form__file">
            {institutional ? "PDF institucional" : "PDF personal"}
            <input
              name="file"
              type="file"
              accept="application/pdf,.pdf"
              required
            />
          </label>
          <Button type="submit" disabled={busy}>
            {busy ? "Guardando…" : "Guardar documento"}
          </Button>
        </form>
      </Card>
      <section aria-labelledby="documents-title">
        <h2 id="documents-title">Documentos disponibles</h2>
        {documents === null ? (
          <Spinner label="Cargando documentos" />
        ) : documents.length === 0 ? (
          <Card>
            <p>Aún no hay documentos.</p>
          </Card>
        ) : (
          <ul className="insurance-list">
            {documents.map((doc) => (
              <li key={doc.id}>
                <Card>
                  <div>
                    <h3>{doc.filename}</h3>
                    <p>
                      Clasificación:{" "}
                      {doc.classification === "individual_policy"
                        ? "Póliza individual"
                        : doc.classification === "institutional_document"
                          ? "Institucional"
                          : "Personal privado"}
                    </p>
                    <p>
                      {doc.processingStatus === "needs_review"
                        ? "PDF sin texto extraíble; requiere revisión"
                        : "Documento validado"}{" "}
                      · {Math.ceil(doc.sizeBytes / 1024)} KB
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => void open(doc.id)}
                  >
                    Ver PDF
                  </Button>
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
          aria-label="Vista del PDF"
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
    </div>
  );
}
