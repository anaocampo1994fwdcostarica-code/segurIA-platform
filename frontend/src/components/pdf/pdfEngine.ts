import { PUBLIC_BASE_URL } from "../../config";

// Adaptador mínimo sobre PDF.js. Aísla la librería (carga diferida, worker local) para que
// el visor y las pruebas dependan solo de esta interfaz pequeña.

export interface PdfRenderJob {
  promise: Promise<void>;
  cancel: () => void;
}

export interface PdfSession {
  numPages: number;
  /** Tamaño de la página en puntos CSS a escala 1. */
  getPageSize: (page: number) => Promise<{ width: number; height: number }>;
  /** Dibuja la página en el canvas a la escala CSS indicada y a la densidad de píxeles dada. */
  render: (
    page: number,
    canvas: HTMLCanvasElement,
    scale: number,
    pixelRatio: number,
  ) => PdfRenderJob;
  /** Cancela la carga y libera el worker y la memoria del documento. */
  destroy: () => Promise<void>;
}

export class PdfEngineError extends Error {
  readonly reason: "invalid" | "password" | "unknown";
  constructor(reason: "invalid" | "password" | "unknown") {
    super(reason);
    this.name = "PdfEngineError";
    this.reason = reason;
  }
}

/**
 * Recursos de PDF.js (fuentes estándar, CMaps, ICC, wasm) publicados por la propia aplicación
 * (`vite-plugins/pdfjs-assets.ts`): sin CDN y sin depender de las fuentes del sistema.
 */
export function pdfjsResourceUrl(
  subfolder: string,
  baseUrl: string = PUBLIC_BASE_URL,
  documentBase: string = document.baseURI,
): string {
  return new URL(`${baseUrl}pdfjs/${subfolder}`, documentBase).href;
}

/**
 * Abre un PDF ya descargado (bytes en memoria). El worker se empaqueta con la aplicación;
 * nunca se usa una CDN. Sin acceso a red desde PDF.js: no hay URL, solo datos.
 */
export async function openPdf(data: Uint8Array): Promise<PdfSession> {
  const pdfjs = await import("pdfjs-dist");
  const { default: workerSrc } =
    await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
  const task = pdfjs.getDocument({
    data,
    disableAutoFetch: true,
    disableStream: true,
    // Sin XFA. En pdfjs-dist 6 el scripting de PDF solo existe en el visor completo
    // (PDFScriptingManager + pdf.sandbox); aquí solo se dibuja en canvas, por lo que no se
    // ejecuta ningún script del documento y no existe la opción `isEvalSupported`.
    enableXfa: false,
    cMapUrl: pdfjsResourceUrl("cmaps/"),
    cMapPacked: true,
    standardFontDataUrl: pdfjsResourceUrl("standard_fonts/"),
    iccUrl: pdfjsResourceUrl("iccs/"),
    wasmUrl: pdfjsResourceUrl("wasm/"),
    useWorkerFetch: true,
    useWasm: true,
    useSystemFonts: false,
    verbosity: pdfjs.VerbosityLevel.ERRORS,
  });
  let doc;
  try {
    doc = await task.promise;
  } catch (error) {
    void task.destroy();
    if (error instanceof pdfjs.PasswordException)
      throw new PdfEngineError("password");
    if (error instanceof pdfjs.InvalidPDFException)
      throw new PdfEngineError("invalid");
    throw new PdfEngineError("unknown");
  }
  return {
    numPages: doc.numPages,
    async getPageSize(page) {
      const proxy = await doc.getPage(page);
      const { width, height } = proxy.getViewport({ scale: 1 });
      return { width, height };
    },
    render(page, canvas, scale, pixelRatio) {
      let cancelRender: () => void = () => undefined;
      let cancelled = false;
      const promise = (async () => {
        const proxy = await doc.getPage(page);
        if (cancelled) return;
        const viewport = proxy.getViewport({ scale: scale * pixelRatio });
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.width = `${Math.floor(viewport.width / pixelRatio)}px`;
        canvas.style.height = `${Math.floor(viewport.height / pixelRatio)}px`;
        const context = canvas.getContext("2d");
        if (!context) throw new PdfEngineError("unknown");
        const task = proxy.render({ canvas, canvasContext: context, viewport });
        cancelRender = () => task.cancel();
        try {
          await task.promise;
        } catch (error) {
          if (error instanceof pdfjs.RenderingCancelledException) return;
          throw error;
        }
      })();
      return {
        promise,
        cancel: () => {
          cancelled = true;
          cancelRender();
        },
      };
    },
    async destroy() {
      await task.destroy();
    },
  };
}
