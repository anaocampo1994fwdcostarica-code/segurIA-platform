import { useCallback, useEffect, useRef, useState } from "react";
import { openPdf, type PdfSession } from "./pdfEngine";
import { describePdfError } from "./pdfErrors";

export type PdfDocumentState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; session: PdfSession; blob: Blob };

/**
 * Descarga (con la autorización que aporte `loadBlob`) y abre el PDF. Cancela y libera todo al
 * desmontar o reintentar. El Blob se conserva en memoria solo mientras el visor está abierto.
 */
export function usePdfDocument(loadBlob: () => Promise<Blob>) {
  const [state, setState] = useState<PdfDocumentState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const loader = useRef(loadBlob);
  useEffect(() => {
    loader.current = loadBlob;
  }, [loadBlob]);

  useEffect(() => {
    let active = true;
    let session: PdfSession | null = null;
    void (async () => {
      try {
        const blob = await loader.current();
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const opened = await openPdf(bytes);
        if (!active) {
          void opened.destroy();
          return;
        }
        session = opened;
        setState({ status: "ready", session: opened, blob });
      } catch (error) {
        if (active)
          setState({ status: "error", message: describePdfError(error) });
      }
    })();
    return () => {
      active = false;
      if (session) void session.destroy();
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setState({ status: "loading" });
    setAttempt((value) => value + 1);
  }, []);
  return { state, retry };
}
