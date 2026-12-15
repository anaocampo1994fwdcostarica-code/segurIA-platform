import { useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Button } from "../design-system";
import * as claims from "../../services/claimsService";
import * as insurance from "../../services/insuranceService";
import { useResource } from "../../hooks/useResource";
import LoadState from "../intelligence/LoadState";
import ClaimAttachDocument from "./ClaimAttachDocument";
import { documentCategoryLabel } from "./claimLabels";
import { NO_EXPEDIENT, useLatestExpedient } from "./useLatestExpedient";
import { useClaimMutation } from "./useClaimMutation";
import { formatDate } from "../../utils/format";

const loadDocuments = (token: string) => insurance.listDocuments(token);

export default function ClaimDocumentsTab({
  claim,
  onChanged,
}: {
  claim: claims.ClaimTracking;
  onChanged: (claim: claims.ClaimTracking) => void;
}) {
  const [attaching, setAttaching] = useState(false);
  const expedient = useLatestExpedient(claim.id, true);
  const documents = useResource(
    attaching ? loadDocuments : null,
    "No pudimos cargar sus documentos.",
  );
  const mutation = useClaimMutation();
  async function attach(documentId: string) {
    const result = await mutation.run(
      claims.attachClaimDocument(claim.id, documentId),
      "No pudimos adjuntar el documento.",
    );
    if (result) onChanged(result.claim);
    return Boolean(result);
  }
  return (
    <div className="claims-stack">
      <div className="claims-actions">
        <Link
          className="ds-button ds-button--primary ds-button--md claims-linkbutton"
          to={`/asegurado/documentos?reembolso=${encodeURIComponent(claim.id)}`}
        >
          Preparar documentación
        </Link>
        <Button
          type="button"
          variant="secondary"
          aria-expanded={attaching}
          onClick={() => setAttaching((open) => !open)}
        >
          Vincular documentos
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={!expedient.latest}
          loading={expedient.busy}
          onClick={() => void expedient.download()}
        >
          Descargar expediente
        </Button>
      </div>
      {!expedient.loading && !expedient.latest && !expedient.loadError && (
        <p className="claims-fine">{NO_EXPEDIENT}</p>
      )}
      {expedient.latest && (
        <p className="claims-fine">
          Expediente consolidado: versión {expedient.latest.versionNumber} ·{" "}
          {expedient.latest.pageCount} páginas · generado el{" "}
          {formatDate(expedient.latest.createdAt.slice(0, 10))}.
        </p>
      )}
      {expedient.loadError && <Alert tone="error">{expedient.loadError}</Alert>}
      {expedient.downloadError && (
        <Alert tone="error">{expedient.downloadError}</Alert>
      )}
      {mutation.error && <Alert tone="error">{mutation.error}</Alert>}
      {attaching ? (
        documents.data ? (
          <ClaimAttachDocument
            claim={claim}
            documents={documents.data.documents}
            busy={mutation.busy}
            onAttach={attach}
          />
        ) : (
          <LoadState
            error={documents.error}
            label="Cargando sus documentos"
            onRetry={() => void documents.reload()}
          />
        )
      ) : claim.documents.length === 0 ? (
        <p className="claims-muted">
          Este reembolso aún no tiene documentos. Use «Preparar documentación»
          para armar el expediente o «Vincular documentos» para adjuntar uno ya
          guardado.
        </p>
      ) : (
        <ul className="claims-docs" aria-label="Documentos del reembolso">
          {claim.documents.map((doc) => (
            <li key={doc.id}>
              <strong>{doc.filename}</strong>
              <span>{documentCategoryLabel(doc.category)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
