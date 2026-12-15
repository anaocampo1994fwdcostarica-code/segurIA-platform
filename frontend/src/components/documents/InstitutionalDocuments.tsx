import { useState, type FormEvent } from "react";
import { Alert, Button, Card } from "../design-system";
import LoadState from "../intelligence/LoadState";
import PdfFilePicker from "../pdf/PdfFilePicker";
import PdfViewer from "../pdf/PdfViewer";
import { useAuth } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import { describeUploadError } from "../../services/apiErrors";
import * as insurance from "../../services/insuranceService";
import { useResource } from "../../hooks/useResource";

const loadDocuments = (token: string) => insurance.listDocuments(token);

/** Vista de la aseguradora (insurer_manager): documentos institucionales de su organización. */
export default function InstitutionalDocuments() {
  const { authorized } = useAuth();
  const documentsResource = useResource(
    loadDocuments,
    "No pudimos cargar sus documentos.",
  );
  const documents = documentsResource.data?.documents;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [viewer, setViewer] = useState<{
    id: string;
    filename: string;
  } | null>(null);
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
    setSaved(false);
    try {
      await authorized(
        (token) =>
          insurance.uploadPrivateDocument("institutional", file, token),
        { safeToRepeat: false },
      );
      formElement.reset();
      setSaved(true);
      await documentsResource.reload();
    } catch (e) {
      if (!(e instanceof StaleSessionError))
        setError(describeUploadError(e, "No pudimos guardar el documento."));
    } finally {
      setBusy(false);
    }
  }
  const open = (id: string) => {
    const selected = documents?.find((doc) => doc.id === id);
    setViewer({ id, filename: selected?.filename ?? "Documento PDF" });
  };
  return (
    <div className="insurance-page">
      <p className="private-portal__eyebrow">Portal de aseguradora</p>
      <h1>Documentos institucionales</h1>
      <p>
        Gestione los PDF de su organización activa. No puede consultar
        documentos privados de asegurados.
      </p>
      {error && <Alert tone="error">{error}</Alert>}
      <Card>
        <h2>Agregar documento institucional</h2>
        <form
          className="insurance-form"
          onSubmit={(event) => void submit(event)}
        >
          <PdfFilePicker
            label="PDF institucional"
            required
            status={busy ? "saving" : saved ? "saved" : "idle"}
            onFileChange={() => setSaved(false)}
          />
          <Button className="pdf-submit" type="submit" disabled={busy}>
            {busy ? "Guardando…" : "Guardar documento"}
          </Button>
        </form>
      </Card>
      <section aria-labelledby="documents-title">
        <h2 id="documents-title">Documentos disponibles</h2>
        {(documentsResource.error || !documents) && (
          <LoadState
            error={documentsResource.error}
            label="Cargando documentos"
            onRetry={() => void documentsResource.reload()}
          />
        )}
        {!documents ? null : documents.length === 0 ? (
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
                    onClick={() => open(doc.id)}
                  >
                    Ver PDF
                  </Button>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>
      {viewer && (
        <PdfViewer
          title={viewer.filename}
          dialogLabel="Vista del PDF"
          filename={viewer.filename}
          loadBlob={() =>
            authorized((token) => insurance.downloadDocument(viewer.id, token))
          }
          onClose={() => setViewer(null)}
        />
      )}
    </div>
  );
}
