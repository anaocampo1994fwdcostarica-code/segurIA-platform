import { useCallback, useState } from "react";
import { useAuth } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import { describeApiError } from "../../services/apiErrors";
import * as claims from "../../services/claimsService";
import { useResource } from "../../hooks/useResource";

/** Última versión consolidada del expediente y su descarga. Solo consulta si `enabled`. */
export function useLatestExpedient(claimId: string, enabled: boolean) {
  const { authorized } = useAuth();
  const load = useCallback(
    (token: string) => claims.listClaimExpedient(claimId, token),
    [claimId],
  );
  const resource = useResource(
    enabled ? load : null,
    "No pudimos consultar el expediente.",
  );
  const [busy, setBusy] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const latest = resource.data?.expedient.versions[0] ?? null;
  const loading = enabled && !resource.data && !resource.error;

  async function download() {
    if (!latest || busy) return;
    setBusy(true);
    setDownloadError(null);
    try {
      const blob = await authorized((token) =>
        claims.downloadClaimExpedient(latest.documentId, token),
      );
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = latest.filename;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (cause) {
      if (!(cause instanceof StaleSessionError))
        setDownloadError(
          describeApiError(cause, "No pudimos descargar el expediente."),
        );
    } finally {
      setBusy(false);
    }
  }
  return {
    latest,
    loading,
    loadError: resource.error,
    reload: resource.reload,
    download,
    busy,
    downloadError,
  };
}

export const NO_EXPEDIENT =
  "Aún no hay expediente consolidado. Prepare la documentación en Mis documentos.";
