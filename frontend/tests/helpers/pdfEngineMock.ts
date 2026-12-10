// Mock del adaptador de PDF.js para pruebas: sin worker ni canvas reales.
import type { PdfSession } from "../../src/components/pdf/pdfEngine";

export function createFakeSession(numPages = 3): PdfSession & {
  renders: { page: number; scale: number }[];
  destroyed: boolean;
  cancels: number;
} {
  const session = {
    numPages,
    renders: [] as { page: number; scale: number }[],
    destroyed: false,
    cancels: 0,
    getPageSize: jest.fn(async () => ({ width: 600, height: 800 })),
    render: jest.fn(
      (page: number, _canvas: HTMLCanvasElement, scale: number) => {
        session.renders.push({ page, scale });
        return {
          promise: Promise.resolve(),
          cancel: () => {
            session.cancels += 1;
          },
        };
      },
    ),
    destroy: jest.fn(async () => {
      session.destroyed = true;
    }),
  };
  return session;
}

export function pdfBlob() {
  const blob = new Blob(["%PDF-1.4 sintetico"], { type: "application/pdf" });
  // jsdom no implementa Blob.arrayBuffer.
  Object.assign(blob, {
    arrayBuffer: async () => new TextEncoder().encode("%PDF-1.4").buffer,
  });
  return blob;
}
