import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ApiError } from "../src/services/api";
import RegistrationPage from "../src/pages/public/RegistrationPage";
import {
  getRegistrationDocuments,
  registerInsured,
} from "../src/services/authService";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

jest.mock("../src/services/authService", () => ({
  getRegistrationDocuments: jest.fn(),
  registerInsured: jest.fn(),
}));

const mockedGetDocuments = jest.mocked(getRegistrationDocuments);
const mockedRegister = jest.mocked(registerInsured);

const documents = [
  {
    id: "terms-version",
    documentType: "terms_and_conditions" as const,
    slug: "terms",
    version: "1.0",
    content: "Términos sintéticos de prueba.",
    contentHash: "a".repeat(64),
    effectiveFrom: "2026-01-01T00:00:00.000Z",
    effectiveTo: null,
    required: true,
    purpose: "terms_and_conditions",
  },
  {
    id: "privacy-version",
    documentType: "privacy_notice" as const,
    slug: "privacy",
    version: "1.0",
    content: "Aviso sintético de prueba.",
    contentHash: "b".repeat(64),
    effectiveFrom: "2026-01-01T00:00:00.000Z",
    effectiveTo: null,
    required: true,
    purpose: "privacy_notice",
  },
];

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/registro"]}>
      <RegistrationPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockedGetDocuments.mockResolvedValue({ documents });
  mockedRegister.mockResolvedValue({ message: "accepted" });
});

test("carga documentos, mantiene consentimientos vacíos y envía el payload correcto", async () => {
  renderPage();
  expect(await screen.findByLabelText("Nombre completo")).toHaveValue("");
  expect(
    screen
      .getAllByRole("checkbox")
      .every((box) => !(box as HTMLInputElement).checked),
  ).toBe(true);

  fireEvent.click(
    screen.getByRole("button", { name: /términos y condiciones/i }),
  );
  expect(screen.getByRole("dialog", { name: /términos/i })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /cerrar documento/i }));
  fireEvent.click(screen.getByRole("button", { name: /mostrar contraseña/i }));
  fireEvent.click(
    screen.getByRole("button", { name: /mostrar confirmación/i }),
  );

  fireEvent.change(screen.getByLabelText("Nombre completo"), {
    target: { value: "Persona Sintética" },
  });
  fireEvent.change(screen.getByLabelText("Correo electrónico"), {
    target: { value: "PERSONA@EXAMPLE.TEST" },
  });
  fireEvent.change(screen.getByLabelText("Contraseña"), {
    target: { value: "Contraseña segura 123" },
  });
  fireEvent.change(screen.getByLabelText("Confirmar contraseña"), {
    target: { value: "Contraseña segura 123" },
  });
  fireEvent.click(screen.getAllByRole("checkbox")[0]);
  fireEvent.click(screen.getAllByRole("checkbox")[1]);
  fireEvent.click(screen.getByRole("button", { name: /crear mi cuenta/i }));

  await waitFor(() => expect(mockedRegister).toHaveBeenCalledTimes(1));
  expect(mockedRegister.mock.calls[0]?.[0]).toEqual({
    fullName: "Persona Sintética",
    email: "persona@example.test",
    password: "Contraseña segura 123",
    legalDecisions: [
      { legalDocumentVersionId: "terms-version", decision: "granted" },
      { legalDocumentVersionId: "privacy-version", decision: "acknowledged" },
    ],
  });
  expect(mockedRegister.mock.calls[0]?.[0]).not.toHaveProperty("confirmation");
});

test("muestra errores de validación y de documentos, y permite reintentar", async () => {
  renderPage();
  await screen.findByLabelText("Nombre completo");
  fireEvent.click(screen.getByRole("button", { name: /crear mi cuenta/i }));
  expect(screen.getByText(/nombre válido/i)).toBeInTheDocument();

  mockedGetDocuments.mockRejectedValueOnce(
    new ApiError("http", "unavailable", { status: 503 }),
  );
  const { unmount } = renderPage();
  expect(await screen.findAllByText(/no podemos continuar/i)).not.toHaveLength(
    0,
  );
  unmount();
});

test("rechaza contraseña corta antes de enviar", async () => {
  renderPage();
  await screen.findByLabelText("Nombre completo");
  fireEvent.change(screen.getByLabelText("Nombre completo"), {
    target: { value: "Persona" },
  });
  fireEvent.change(screen.getByLabelText("Correo electrónico"), {
    target: { value: "persona@example.test" },
  });
  fireEvent.change(screen.getByLabelText("Contraseña"), {
    target: { value: "corta" },
  });
  fireEvent.change(screen.getByLabelText("Confirmar contraseña"), {
    target: { value: "corta" },
  });
  fireEvent.click(screen.getAllByRole("checkbox")[0]);
  fireEvent.click(screen.getAllByRole("checkbox")[1]);
  fireEvent.click(screen.getByRole("button", { name: /crear mi cuenta/i }));
  expect(screen.getByRole("alert")).toHaveTextContent(/entre 15 y 64/i);
  expect(mockedRegister).not.toHaveBeenCalled();
});
