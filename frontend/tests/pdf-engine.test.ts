import {
  PdfEngineError,
  openPdf,
  pdfjsResourceUrl,
} from "../src/components/pdf/pdfEngine";

jest.mock("../src/config", () => ({ PUBLIC_BASE_URL: "/" }));

jest.mock("pdfjs-dist", () => {
  class PasswordException extends Error {}
  class InvalidPDFException extends Error {}
  class RenderingCancelledException extends Error {}
  return {
    getDocument: jest.fn(),
    GlobalWorkerOptions: {},
    VerbosityLevel: { ERRORS: 1 },
    PasswordException,
    InvalidPDFException,
    RenderingCancelledException,
  };
});
jest.mock(
  "pdfjs-dist/build/pdf.worker.min.mjs?url",
  () => ({ __esModule: true, default: "/assets/worker.mjs" }),
  { virtual: true },
);

const pdfjs = jest.requireMock("pdfjs-dist");
const getDocument: jest.Mock = pdfjs.getDocument;
const {
  GlobalWorkerOptions,
  PasswordException,
  InvalidPDFException,
  RenderingCancelledException,
} = pdfjs;

function fakeTask(overrides: Record<string, unknown> = {}) {
  const page = {
    getViewport: ({ scale }: { scale: number }) => ({
      width: 100 * scale,
      height: 200 * scale,
    }),
    render: jest.fn(() => ({ promise: Promise.resolve(), cancel: jest.fn() })),
  };
  const doc = { numPages: 2, getPage: jest.fn(async () => page) };
  const task = {
    promise: Promise.resolve(doc),
    destroy: jest.fn(async () => undefined),
    ...overrides,
  };
  return { task, page, doc };
}

beforeEach(() => getDocument.mockReset());

test("construye URLs absolutas de los recursos locales, sin CDN", () => {
  expect(pdfjsResourceUrl("cmaps/", "/", "http://localhost/app/")).toBe(
    "http://localhost/pdfjs/cmaps/",
  );
  expect(
    pdfjsResourceUrl("wasm/", "/seguria/", "https://x.test/seguria/doc"),
  ).toBe("https://x.test/seguria/pdfjs/wasm/");
});

test("abre el PDF con recursos locales, sin scripts ni red propia", async () => {
  const { task } = fakeTask();
  getDocument.mockReturnValue(task);
  const session = await openPdf(new Uint8Array([1]));
  const options = getDocument.mock.calls[0][0];
  expect(options).toMatchObject({
    cMapPacked: true,
    useSystemFonts: false,
    useWorkerFetch: true,
    useWasm: true,
    enableXfa: false,
    disableAutoFetch: true,
    disableStream: true,
  });
  for (const key of ["cMapUrl", "standardFontDataUrl", "iccUrl", "wasmUrl"]) {
    expect(options[key]).toMatch(
      new RegExp(`^${window.location.origin}/pdfjs/`),
    );
    expect(options[key]).toMatch(/\/$/);
  }
  expect(options).not.toHaveProperty("url");
  expect(options).not.toHaveProperty("enableScripting");
  expect(GlobalWorkerOptions.workerSrc).toBe("/assets/worker.mjs");
  expect(session.numPages).toBe(2);
});

test("destroy libera la tarea (worker y documento)", async () => {
  const { task } = fakeTask();
  getDocument.mockReturnValue(task);
  const session = await openPdf(new Uint8Array([1]));
  await session.destroy();
  expect(task.destroy).toHaveBeenCalledTimes(1);
});

test.each([
  [new PasswordException("x"), "password"],
  [new InvalidPDFException("x"), "invalid"],
  [new Error("x"), "unknown"],
])(
  "un fallo de apertura destruye la tarea y se traduce (%#)",
  async (error, reason) => {
    const { task } = fakeTask({ promise: Promise.reject(error) });
    getDocument.mockReturnValue(task);
    await expect(openPdf(new Uint8Array([1]))).rejects.toMatchObject({
      name: "PdfEngineError",
      reason,
    });
    expect(task.destroy).toHaveBeenCalledTimes(1);
    expect(PdfEngineError).toBeDefined();
  },
);

test("render cancelado antes de empezar no dibuja; cancelar a medias cancela la tarea de PDF.js", async () => {
  const { task, page } = fakeTask();
  getDocument.mockReturnValue(task);
  const session = await openPdf(new Uint8Array([1]));
  const canvas = document.createElement("canvas");
  canvas.getContext = jest.fn(() => ({})) as never;

  const early = session.render(1, canvas, 1, 1);
  early.cancel();
  await early.promise;
  expect(page.render).not.toHaveBeenCalled();

  const cancel = jest.fn();
  let reject!: (e: unknown) => void;
  page.render.mockReturnValueOnce({
    promise: new Promise<void>((_, r) => (reject = r)),
    cancel,
  });
  const job = session.render(1, canvas, 2, 1);
  await new Promise((r) => setTimeout(r, 0));
  job.cancel();
  expect(cancel).toHaveBeenCalledTimes(1);
  reject(new RenderingCancelledException("c"));
  await expect(job.promise).resolves.toBeUndefined();
  expect(canvas.width).toBe(200);
});
