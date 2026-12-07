import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { PoliciesPage } from "../src/pages/private/PoliciesPage";
import DocumentsPage from "../src/pages/private/DocumentsPage";
import * as insurance from "../src/services/insuranceService";
import type { ReactNode } from "react";

const mockAuthHook = jest.fn();
jest.mock("../src/auth/useAuth", () => ({
  useAuth: () => mockAuthHook(),
}));
jest.mock("../src/services/insuranceService");
jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

const policy = {
  id: "123e4567-e89b-42d3-a456-426614174000",
  policyType: "medical" as const,
  policyNumberMasked: "••••1234",
  startDate: "2026-01-01",
  endDate: "2027-01-01",
  renewalDate: null,
  insurerName: null,
  status: "pending_review",
  currentVersion: null,
  createdAt: "2026-12-01T00:00:00.000Z",
};

function renderPage(element: ReactNode) {
  render(
    <MemoryRouter initialEntries={["/asegurado/polizas"]}>
      <Routes>
        <Route path="/asegurado/polizas" element={element} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mockAuthHook.mockReturnValue({
    user: {
      id: "user-synthetic",
      fullName: "Persona Sintética",
      role: "insured",
    },
    authorized: (operation: (token: string) => Promise<unknown>) =>
      operation("synthetic-access-token"),
  });
  jest.clearAllMocks();
  jest
    .mocked(insurance.listInsuranceProducts)
    .mockResolvedValue({ products: [] });
});

test("muestra pólizas solo desde el servicio autenticado", async () => {
  jest.mocked(insurance.listPolicies).mockResolvedValue({ policies: [policy] });
  renderPage(<PoliciesPage />);
  expect(
    await screen.findByRole("heading", { name: "Médico · ••••1234" }),
  ).toBeInTheDocument();
  expect(insurance.listPolicies).toHaveBeenCalledWith("synthetic-access-token");
});

test("envía registro y PDF sintéticos mediante el flujo protegido", async () => {
  const user = userEvent.setup();
  jest.mocked(insurance.listPolicies).mockResolvedValue({ policies: [] });
  jest
    .mocked(insurance.createPolicy)
    .mockResolvedValue({ policy: { id: policy.id, status: "pending_review" } });
  renderPage(<PoliciesPage />);
  await screen.findByText("Aún no hay pólizas registradas.");
  await user.selectOptions(screen.getByLabelText("Tipo de seguro"), "auto");
  await user.type(screen.getByLabelText("Número de póliza"), "SINT-123456");
  const fileInput = screen.getByLabelText("PDF original") as HTMLInputElement;
  await user.upload(
    fileInput,
    new File(["%PDF-sintetico"], "synthetic.pdf", { type: "application/pdf" }),
  );
  expect(fileInput.files).toHaveLength(1);
  fireEvent.submit(fileInput.closest("form")!);
  await waitFor(() =>
    expect(insurance.createPolicy).toHaveBeenCalledWith(
      expect.objectContaining({
        policyType: "auto",
        policyNumber: "SINT-123456",
      }),
      expect.any(File),
      "synthetic-access-token",
    ),
  );
});

test("gestor usa la vista institucional sin mostrar textos de documentos privados", async () => {
  mockAuthHook.mockReturnValue({
    user: {
      id: "manager-synthetic",
      fullName: "Gestora Sintética",
      role: "insurer_manager",
    },
    authorized: (operation: (token: string) => Promise<unknown>) =>
      operation("synthetic-manager-token"),
  });
  jest.mocked(insurance.listDocuments).mockResolvedValue({ documents: [] });
  render(
    <MemoryRouter>
      <DocumentsPage />
    </MemoryRouter>,
  );
  expect(
    await screen.findByRole("heading", { name: "Documentos institucionales" }),
  ).toBeInTheDocument();
  expect(
    screen.getByText(/No puede consultar documentos privados de asegurados/),
  ).toBeInTheDocument();
});
