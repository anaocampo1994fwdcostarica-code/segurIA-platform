import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PdfFilePicker from "../src/components/pdf/PdfFilePicker";
import {
  formatFileSize,
  MAX_PDF_BYTES,
  validatePdfFile,
} from "../src/components/pdf/pdfFile";

const pdf = (name = "poliza-sintetica.pdf", size = 0) => {
  const file = new File(["synthetic pdf"], name, { type: "application/pdf" });
  if (size) Object.defineProperty(file, "size", { value: size });
  return file;
};

test("formatea tamaños y valida PDF, vacío y límite de 15 MiB", () => {
  expect(formatFileSize(80 * 1024)).toBe("0,08 MB");
  expect(formatFileSize(5 * 1024 * 1024)).toBe("5,00 MB");
  expect(validatePdfFile(pdf())).toBeNull();
  expect(
    validatePdfFile(new File(["x"], "a.txt", { type: "text/plain" })),
  ).toMatch(/PDF/);
  expect(
    validatePdfFile(new File([], "a.pdf", { type: "application/pdf" })),
  ).toMatch(/vacío/);
  expect(validatePdfFile(pdf("a.pdf", MAX_PDF_BYTES))).toBeNull();
  expect(validatePdfFile(pdf("a.pdf", MAX_PDF_BYTES + 1))).toMatch(/15 MB/);
});

test("el selector muestra el límite, acepta, sustituye y quita el archivo", async () => {
  const user = userEvent.setup();
  const onFileChange = jest.fn();
  render(
    <form>
      <PdfFilePicker
        label="PDF original"
        required
        onFileChange={onFileChange}
      />
    </form>,
  );
  expect(screen.getByText(/Tamaño máximo: 15 MB/)).toHaveAttribute(
    "title",
    expect.stringContaining("15 728 640 bytes"),
  );
  const input = screen.getByLabelText("PDF original") as HTMLInputElement;
  await user.upload(
    input,
    pdf(
      "poliza-sintetica-con-un-nombre-muy-largo-para-probar-elipsis.pdf",
      80 * 1024,
    ),
  );
  const name = screen.getByText(/poliza-sintetica-con-un-nombre/);
  expect(name).toHaveAttribute("title", expect.stringContaining("elipsis.pdf"));
  expect(screen.getByText("0,08 MB")).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: /Sustituir archivo/ }),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: /Quitar archivo/ }));
  expect(screen.queryByText(/poliza-sintetica-con/)).not.toBeInTheDocument();
  expect(onFileChange).toHaveBeenLastCalledWith(null);
});

test("rechaza localmente archivos no PDF y demasiado grandes", async () => {
  const user = userEvent.setup({ applyAccept: false });
  render(
    <form>
      <PdfFilePicker label="PDF original" />
    </form>,
  );
  const input = screen.getByLabelText("PDF original");
  await user.upload(input, new File(["x"], "nota.txt", { type: "text/plain" }));
  expect(screen.getByRole("alert")).toHaveTextContent(/formato PDF/);
  await user.upload(input, pdf("grande.pdf", MAX_PDF_BYTES + 1));
  expect(screen.getByRole("alert")).toHaveTextContent(
    /supera el máximo de 15 MB/,
  );
  expect(screen.queryByText("grande.pdf")).not.toBeInTheDocument();
});

test("la zona se opera con Enter y Espacio y soporta soltar archivos", async () => {
  const user = userEvent.setup();
  render(
    <form>
      <PdfFilePicker label="PDF original" />
    </form>,
  );
  const input = screen.getByLabelText("PDF original") as HTMLInputElement;
  const click = jest.spyOn(input, "click").mockImplementation(() => undefined);
  const zone = screen.getByRole("button", {
    name: /Seleccionar archivo para PDF original/,
  });
  zone.focus();
  await user.keyboard("{Enter}");
  await user.keyboard(" ");
  expect(click).toHaveBeenCalledTimes(2);
  const dropped = pdf("soltado.pdf", 2048);
  const { fireEvent } = await import("@testing-library/react");
  fireEvent.drop(zone, { dataTransfer: { files: [dropped] } });
  expect(screen.getByText("soltado.pdf")).toBeInTheDocument();
});

test("anuncia guardando y documento guardado", () => {
  const { rerender } = render(<PdfFilePicker status="saving" />);
  expect(screen.getByRole("status")).toHaveTextContent("Guardando…");
  rerender(<PdfFilePicker status="saved" />);
  expect(screen.getByRole("status")).toHaveTextContent("Documento guardado");
});
