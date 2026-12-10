import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PdfViewer from "../src/components/pdf/PdfViewer";
import { ApiError } from "../src/services/api";
import { createFakeSession, pdfBlob } from "./helpers/pdfEngineMock";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

const mockOpenPdf = jest.fn();
jest.mock("../src/components/pdf/pdfEngine", () => ({
  openPdf: (...args: unknown[]) => mockOpenPdf(...args),
  PdfEngineError: class PdfEngineError extends Error {
    reason: string;
    constructor(reason: string) {
      super(reason);
      this.reason = reason;
    }
  },
}));

function setup(overrides: Partial<Parameters<typeof PdfViewer>[0]> = {}) {
  const session = createFakeSession(3);
  mockOpenPdf.mockResolvedValue(session);
  const props = {
    loadBlob: jest.fn().mockResolvedValue(pdfBlob()),
    title: "Póliza sintética",
    filename: "poliza.pdf",
    onClose: jest.fn(),
    ...overrides,
  };
  const view = render(<PdfViewer {...props} />);
  return { session, props, ...view };
}

beforeEach(() => mockOpenPdf.mockReset());

test("muestra carga, luego el documento en canvas y anuncia la página", async () => {
  const { session } = setup();
  expect(
    screen.getByRole("dialog", { name: "Póliza sintética" }),
  ).toHaveAttribute("aria-modal", "true");
  expect(screen.getByText(/Cargando documento/)).toHaveAttribute(
    "role",
    "status",
  );
  expect(
    await screen.findByLabelText("Página 1 del documento"),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("Número de página")).toHaveValue("1");
  expect(screen.getByText("de 3")).toBeInTheDocument();
  await waitFor(() => expect(session.render).toHaveBeenCalled());
  expect(screen.getByText("Página 1 de 3", { selector: "p" })).toHaveAttribute(
    "aria-live",
    "polite",
  );
});

test("navega con botones, campo de página y teclado", async () => {
  const user = userEvent.setup();
  const { session } = setup();
  await screen.findByLabelText("Página 1 del documento");
  expect(
    screen.getByRole("button", { name: "Página anterior" }),
  ).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "Página siguiente" }));
  expect(
    await screen.findByLabelText("Página 2 del documento"),
  ).toBeInTheDocument();
  const field = screen.getByLabelText("Número de página");
  await user.clear(field);
  await user.type(field, "3{Enter}");
  expect(
    await screen.findByLabelText("Página 3 del documento"),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Página siguiente" }),
  ).toBeDisabled();
  screen.getByRole("dialog").focus();
  await user.keyboard("{ArrowLeft}");
  expect(
    await screen.findByLabelText("Página 2 del documento"),
  ).toBeInTheDocument();
  await user.keyboard("{PageUp}");
  expect(
    await screen.findByLabelText("Página 1 del documento"),
  ).toBeInTheDocument();
  await user.keyboard("{PageDown}");
  expect(
    await screen.findByLabelText("Página 2 del documento"),
  ).toBeInTheDocument();
  expect(session.cancels).toBeGreaterThan(0); // render anterior cancelado al cambiar
});

test("acerca, aleja y ajusta al ancho", async () => {
  const user = userEvent.setup();
  const { session } = setup();
  await screen.findByLabelText("Página 1 del documento");
  const fit = screen.getByRole("button", { name: "Ajustar al ancho" });
  expect(fit).toHaveAttribute("aria-pressed", "true");
  await user.click(screen.getByRole("button", { name: "Acercar" }));
  expect(fit).toHaveAttribute("aria-pressed", "false");
  const last = () => session.renders.at(-1)!.scale;
  await waitFor(() => expect(last()).toBeCloseTo(1.25));
  await user.click(screen.getByRole("button", { name: "Alejar" }));
  await user.click(screen.getByRole("button", { name: "Alejar" }));
  await waitFor(() => expect(last()).toBeCloseTo(0.75));
  screen.getByRole("dialog").focus();
  await user.keyboard("+");
  await waitFor(() => expect(last()).toBeCloseTo(1));
  await user.click(fit);
  expect(fit).toHaveAttribute("aria-pressed", "true");
});

test("descarga con el blob en memoria o con onDownload", async () => {
  const user = userEvent.setup();
  const onDownload = jest.fn();
  setup({ onDownload });
  await screen.findByLabelText("Página 1 del documento");
  await user.click(screen.getByRole("button", { name: "Descargar PDF" }));
  expect(onDownload).toHaveBeenCalledWith(expect.any(Blob));
});

test("descarga por defecto crea y revoca la URL temporal", async () => {
  const user = userEvent.setup();
  const create = jest.fn(() => "blob:sintetico");
  const revoke = jest.fn();
  Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
  const click = jest
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => undefined);
  setup();
  await screen.findByLabelText("Página 1 del documento");
  await user.click(screen.getByRole("button", { name: "Descargar PDF" }));
  expect(create).toHaveBeenCalled();
  expect(click).toHaveBeenCalled();
  expect(revoke).toHaveBeenCalledWith("blob:sintetico");
  click.mockRestore();
});

test("Esc y el botón cierran; el foco vuelve al elemento que abrió", async () => {
  const user = userEvent.setup();
  const onClose = jest.fn();
  const { session, unmount } = (() => {
    const opener = document.createElement("button");
    document.body.append(opener);
    opener.focus();
    const result = setup({ onClose });
    return {
      ...result,
      unmount: () => {
        result.unmount();
        return opener;
      },
    };
  })();
  await screen.findByLabelText("Página 1 del documento");
  expect(screen.getByRole("dialog")).toHaveFocus();
  await user.keyboard("{Escape}");
  expect(onClose).toHaveBeenCalledTimes(1);
  await user.click(screen.getByRole("button", { name: "Cerrar vista" }));
  expect(onClose).toHaveBeenCalledTimes(2);
  const opener = unmount();
  expect(opener).toHaveFocus();
  expect(session.destroyed).toBe(true);
  opener.remove();
});

test("el foco queda atrapado dentro del diálogo con Tab", async () => {
  const user = userEvent.setup();
  setup();
  await screen.findByLabelText("Página 1 del documento");
  await user.tab({ shift: true });
  expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(
    true,
  );
  for (let i = 0; i < 12; i += 1) {
    await user.tab();
    expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(
      true,
    );
  }
});

test.each([
  [new ApiError("network", "x"), /conectar con el servicio/],
  [new ApiError("http", "x", { status: 403 }), /No tiene permiso/],
  [new ApiError("http", "x", { status: 401 }), /sesión expiró/],
  [new Error("boom"), /No pudimos abrir el documento/],
])(
  "error de carga con mensaje comprensible y Reintentar (%#)",
  async (error, text) => {
    const user = userEvent.setup();
    const loadBlob = jest
      .fn()
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce(pdfBlob());
    setup({ loadBlob });
    expect(await screen.findByRole("alert")).toHaveTextContent(text);
    expect(screen.queryByText("boom")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(
      await screen.findByLabelText("Página 1 del documento"),
    ).toBeInTheDocument();
    expect(loadBlob).toHaveBeenCalledTimes(2);
  },
);

test("PDF dañado informa claramente", async () => {
  const { PdfEngineError } = jest.requireMock(
    "../src/components/pdf/pdfEngine",
  );
  const loadBlob = jest.fn().mockResolvedValue(pdfBlob());
  mockOpenPdf.mockRejectedValue(new PdfEngineError("invalid"));
  render(
    <PdfViewer
      loadBlob={loadBlob}
      title="T"
      filename="t.pdf"
      onClose={jest.fn()}
    />,
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(/dañado/);
});

test("destruye la sesión si se desmonta durante la apertura", async () => {
  const session = createFakeSession(1);
  let resolve!: (value: unknown) => void;
  mockOpenPdf.mockReturnValue(new Promise((r) => (resolve = r)));
  const { unmount } = render(
    <PdfViewer
      loadBlob={() => Promise.resolve(pdfBlob())}
      title="T"
      filename="t.pdf"
      onClose={jest.fn()}
    />,
  );
  await waitFor(() => expect(mockOpenPdf).toHaveBeenCalled());
  unmount();
  await act(async () => resolve(session));
  expect(session.destroyed).toBe(true);
});

test("la descarga usa el nombre indicado y añade .pdf si falta", async () => {
  const user = userEvent.setup();
  Object.assign(URL, {
    createObjectURL: jest.fn(() => "blob:x"),
    revokeObjectURL: jest.fn(),
  });
  const names: string[] = [];
  const click = jest
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
  const { unmount } = setup({ filename: "poliza-sintetica" });
  await screen.findByLabelText("Página 1 del documento");
  await user.click(screen.getByRole("button", { name: "Descargar PDF" }));
  unmount();
  setup({ filename: "Otra.PDF" });
  await screen.findByLabelText("Página 1 del documento");
  await user.click(screen.getByRole("button", { name: "Descargar PDF" }));
  expect(names).toEqual(["poliza-sintetica.pdf", "Otra.PDF"]);
  click.mockRestore();
});

test("montar y desmontar varias veces libera cada sesión y cancela sus renders", async () => {
  const sessions: ReturnType<typeof createFakeSession>[] = [];
  for (let i = 0; i < 5; i += 1) {
    const { session, unmount } = setup();
    sessions.push(session);
    await screen.findByLabelText("Página 1 del documento");
    await waitFor(() => expect(session.render).toHaveBeenCalled());
    unmount();
  }
  expect(sessions.every((s) => s.destroyed)).toBe(true);
  expect(sessions.every((s) => s.destroy.mock.calls.length === 1)).toBe(true);
  // Cada render iniciado se cancela al desmontar el canvas.
  for (const s of sessions) expect(s.cancels).toBe(s.render.mock.calls.length);
});
