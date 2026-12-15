import { Link } from "react-router-dom";
import { Alert } from "../design-system";
import LoadState from "../intelligence/LoadState";
import ClaimExpedient from "../claims/ClaimExpedient";
import type { ClaimTracking } from "../../services/claimsService";
import type { Authorized } from "./useDocumentLibrary";

/** Documentación de un reembolso: se abre desde «Preparar documentación» en Mis reembolsos. */
export default function ClaimDocumentationPanel({
  claim,
  failed,
  authorized,
}: {
  claim: ClaimTracking | undefined;
  failed: boolean;
  authorized: Authorized;
}) {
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
          {failed ? (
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
