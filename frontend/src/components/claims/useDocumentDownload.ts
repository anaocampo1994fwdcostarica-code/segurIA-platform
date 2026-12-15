import { useState } from "react";
import { useAuth } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import { describeApiError } from "../../services/apiErrors";
import { downloadDocument } from "../../services/insuranceService";

/** Descarga de un documento del trámite (mismo servicio que Mis documentos). */
export function useDocumentDownload() {
  const { authorized } = useAuth();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function download(id: string, filename: string) {
    if (busyId) return;
    setBusyId(id);
    setError(null);
    try {
      const blob = await authorized((token) => downloadDocument(id, token));
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (cause) {
      if (!(cause instanceof StaleSessionError))
        setError(describeApiError(cause, `No pudimos descargar ${filename}.`));
    } finally {
      setBusyId(null);
    }
  }
  return { download, busyId, error };
}
