import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import ClaimAttachDocument from "../src/components/claims/ClaimAttachDocument";
import { claimStatusLabel } from "../src/components/claims/claimLabels";
import { policyTypeLabel } from "../src/components/intelligence/labels";
import type { ClaimTracking } from "../src/services/claimsService";
import type { ManagedDocument } from "../src/services/insuranceService";

const document = {
  id: "doc-1",
  filename: "factura-sintetica.pdf",
  sizeBytes: 2048,
} as ManagedDocument;
const claim = (documents: Array<Partial<ManagedDocument>> = []) =>
  ({ documents }) as unknown as ClaimTracking;

test("traduce tipos de póliza y estados, y conserva lo desconocido", () => {
  expect(policyTypeLabel("medical")).toBe("Médico");
  expect(policyTypeLabel("Clínica dental")).toBe("Clínica dental");
  expect(policyTypeLabel("toString")).toBe("toString");
  expect(claimStatusLabel("in_review")).toBe("En revisión");
  expect(claimStatusLabel("otro")).toBe("otro");
});

test("adjunta un documento sin IA y confirma el resultado", async () => {
  const onAttach = jest.fn().mockResolvedValue(true);
  render(
    <ClaimAttachDocument
      claim={claim()}
      documents={[document]}
      busy={false}
      onAttach={onAttach}
    />,
  );
  expect(
    screen.getByText("Aún no hay documentos adjuntos."),
  ).toBeInTheDocument();
  const button = screen.getByRole("button", { name: "Adjuntar documento" });
  expect(button).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Documento a adjuntar"), {
    target: { value: "doc-1" },
  });
  fireEvent.click(button);
  expect(onAttach).toHaveBeenCalledWith("doc-1");
  await waitFor(() =>
    expect(screen.getByRole("status")).toHaveTextContent("Documento adjuntado"),
  );
});

test("no confirma si el adjunto falla", async () => {
  const onAttach = jest.fn().mockResolvedValue(false);
  render(
    <ClaimAttachDocument
      claim={claim()}
      documents={[document]}
      busy={false}
      onAttach={onAttach}
    />,
  );
  const select = screen.getByLabelText("Documento a adjuntar");
  fireEvent.change(select, { target: { value: "doc-1" } });
  fireEvent.click(screen.getByRole("button", { name: "Adjuntar documento" }));
  await waitFor(() => expect(onAttach).toHaveBeenCalled());
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
  expect(select).toHaveValue("doc-1");
});

test.each([
  [[], [], "súbalo primero en Mis documentos"],
  [[document], [document], "ya están adjuntos"],
] as const)(
  "explica por qué no hay nada que adjuntar",
  (documents, attached, text) => {
    render(
      <ClaimAttachDocument
        claim={claim([...attached])}
        documents={[...documents]}
        busy={false}
        onAttach={jest.fn()}
      />,
    );
    expect(screen.getByText(new RegExp(text))).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Adjuntar documento" }),
    ).not.toBeInTheDocument();
  },
);
