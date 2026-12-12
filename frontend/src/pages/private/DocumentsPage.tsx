import { useCallback, useMemo, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Alert, Button, Card } from "../../components/design-system";
import LoadState from "../../components/intelligence/LoadState";
import DocumentReviewStatus from "../../components/insights/DocumentReviewStatus";
import PdfFilePicker from "../../components/pdf/PdfFilePicker";
import PdfViewer from "../../components/pdf/PdfViewer";
import { useAuth } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import { describeUploadError } from "../../services/apiErrors";
import * as insurance from "../../services/insuranceService";
import { getDocumentInsights } from "../../services/insightsService";
import type { DocumentInsightItem } from "../../types/insights";
import { useResource } from "../../hooks/useResource";
import ClaimExpedient from "../../components/claims/ClaimExpedient";
import * as claimsApi from "../../services/claimsService";
import "../../components/claims/claims-center.css";

const loadDocuments = (token: string) => insurance.listDocuments(token);
const loadReviews = (token: string) => getDocumentInsights(token);

/** Documentación de un reembolso: se abre desde «Preparar documentación» en Mis reembolsos. */
function ClaimDocumentationPanel({
  claimId,
  authorized,
}: {
  claimId: string;
  authorized: ReturnType<typeof useAuth>["authorized"];
}) {
  const load = useCallback(
    (token: string) => claimsApi.getClaim(token, claimId),
    [claimId],
  );
  const resource = useResource(load, "No pudimos abrir este reembolso.");
  const claim = resource.data?.claim;
  return (
    <section className="claims-doc-panel" aria-labelledby="claim-doc-title">
      {claim ? (
        <>
          <h2 id="claim-doc-title">
            Documentación del reembolso {claim.careLabel} ·{" "}
            {claim.trackingNumber ?? "Pendiente de asignar"}
          </h2>
          <p>
            <Link
              to={`/asegurado/reembolsos?reembolso=${encodeURIComponent(claim.id)}`}
            >
              Volver al reembolso
            </Link>
          </p>
          <ClaimExpedient claimId={claim.id} authorized={authorized} />
        </>
      ) : (
        <>
          <h2 id="claim-doc-title">Documentación del reembolso</h2>
          {resource.error ? (
            <Alert tone="warning">
              No encontramos ese reembolso entre los suyos. Revise la lista en{" "}
              <Link to="/asegurado/reembolsos">Mis reembolsos</Link>.
            </Alert>
          ) : (
            <LoadState
              error={null}
              label="Cargando el reembolso"
              onRetry={() => undefined}
            />
          )}
        </>
      )}
    </section>
  );
}

export default function DocumentsPage() {
  const { authorized, user } = useAuth();
  const institutional = user?.role === "insurer_manager";
  const [query] = useSearchParams();
  const claimId = institutional ? null : query.get("reembolso");
  const documentsResource = useResource(
    loadDocuments,
    "No pudimos cargar sus documentos.",
  );
  // Solo lectura de lo ya revisado; nunca pide una revisión nueva. Si falla, no estorba.
  const reviewsResource = useResource(
    institutional ? null : loadReviews,
    "No pudimos consultar la revisión documental.",
  );
  const documents = documentsResource.data?.documents;
  const reviews = useMemo(
    () =>
      new Map<string, DocumentInsightItem>(
        reviewsResource.data?.items?.map((entry) => [entry.documentId, entry]),
      ),
    [reviewsResource.data],
  );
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
          insurance.uploadPrivateDocument(
            institutional ? "institutional" : "personal_private",
            file,
            token,
          ),
        { safeToRepeat: false },
      );
      formElement.reset();
      setSaved(true);
      await documentsResource.reload();
      void reviewsResource.reload();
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
      <p className="private-portal__eyebrow">
        {institutional ? "Portal de aseguradora" : "Su espacio de asegurado"}
      </p>
      <h1>{institutional ? "Documentos institucionales" : "Mis documentos"}</h1>
      <p>
        {institutional
          ? "Gestione los PDF de su organización activa. No puede consultar documentos privados de asegurados."
          : "Los documentos personales son privados y solo usted puede consultarlos."}
      </p>
      {claimId && (
        <ClaimDocumentationPanel claimId={claimId} authorized={authorized} />
      )}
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
          <PdfFilePicker
            label={institutional ? "PDF institucional" : "PDF personal"}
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
                    {reviews.get(doc.id) && (
                      <DocumentReviewStatus
                        item={reviews.get(doc.id) as DocumentInsightItem}
                      />
                    )}
                    {reviews.get(doc.id)?.context.type === "claim" && (
                      <p>
                        <Link to="/asegurado/reembolsos">
                          Ver qué le falta entregar en Mis reembolsos
                        </Link>
                      </p>
                    )}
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
