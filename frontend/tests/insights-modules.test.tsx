// Análisis con IA dentro de cada módulo: pólizas, estimación, documentos y redirección de la
// antigua ruta «Agentes IA». Datos sintéticos; los servicios están simulados.
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import PolicyInsights from "../src/components/insights/PolicyInsights";
import DocumentsPage from "../src/pages/private/DocumentsPage";
import { NAVIGATION } from "../src/components/private/navigation";
import { ROLE_ROUTES } from "../src/routes/roleRoutes";
import * as insights from "../src/services/insightsService";
import * as insurance from "../src/services/insuranceService";
import type { InsightView, ProfileData } from "../src/types/insights";

const mockAuthHook = jest.fn();
jest.mock("../src/auth/useAuth", () => ({ useAuth: () => mockAuthHook() }));
jest.mock("../src/services/insightsService");
jest.mock("../src/services/insuranceService");
jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

const target = { policyId: "policy-1", versionId: "version-1" };
const view = <T,>(
  kind: InsightView["kind"],
  overrides: Partial<InsightView<T>> = {},
): InsightView<T> => ({
  kind,
  status: "ready",
  reason: null,
  stale: false,
  generatedAt: "2026-12-05T15:00:00.000Z",
  mode: "simulated",
  canRequest: true,
  data: null,
  ...overrides,
});
const profile = (statement: string): ProfileData => ({
  points: [
    {
      statement,
      citations: [
        {
          ref: "C1",
          type: "clause",
          id: "c-1",
          quote: "Cobertura de hospitalización",
          title: "Hospitalización",
          pageNumber: 2,
          sectionRef: null,
          sourceUrl: null,
          verifiedAt: null,
        },
      ],
    },
  ],
  notFound: ["No se menciona cirugía estética."],
  needsConfirmation: ["Confirme el plazo."],
  disclaimer: "Orientación informativa.",
});
const policyInsights = (
  overrides: Partial<insights.PolicyInsights> = {},
): insights.PolicyInsights => ({
  policyVersion: { id: "version-1", versionNumber: 1 },
  analysis: { status: "succeeded", confirmed: true, errorCode: null },
  coverage: view("coverage", { data: profile("Cubre hospitalización.") }),
  exclusions: view("exclusions", { data: profile("Excluye cirugía.") }),
  ...overrides,
});

beforeEach(() => {
  jest.resetAllMocks();
  mockAuthHook.mockReturnValue({
    user: { id: "u-1", fullName: "Persona", role: "insured" },
    authorized: (operation: (token: string) => Promise<unknown>) =>
      operation("token"),
  });
  jest.mocked(insights.getPolicyInsights).mockResolvedValue(policyInsights());
  jest.mocked(insights.listCostEstimates).mockResolvedValue({ estimates: [] });
});

describe("coberturas y exclusiones en la póliza", () => {
  it("muestra origen, citas, simulado y limitaciones sin llamar a la IA al abrir", async () => {
    render(
      <MemoryRouter>
        <PolicyInsights target={target} />
      </MemoryRouter>,
    );
    expect(
      await screen.findByText("Cubre hospitalización."),
    ).toBeInTheDocument();
    expect(screen.getByText("Coberturas de su póliza")).toBeInTheDocument();
    expect(
      screen.getByText("Exclusiones, límites y plazos"),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Simulado")).toHaveLength(2);
    expect(screen.getAllByText(/Resultado simulado/)).toHaveLength(2);
    for (const note of screen.getAllByText(/^Preparado el /))
      expect(note.textContent).not.toMatch(/\.\./);
    expect(screen.getAllByText("Orientación informativa.")).toHaveLength(2);
    expect(screen.getAllByText(/Cobertura de hospitalización/).length).toBe(2);
    expect(
      screen.queryByText(/CoverageAI|ExclusionAI|PolicyReader/),
    ).toBeNull();
    expect(insights.refreshPolicyInsights).not.toHaveBeenCalled();
  });

  it("solo actualiza con el botón explícito", async () => {
    const user = userEvent.setup();
    jest.mocked(insights.refreshPolicyInsights).mockResolvedValue({
      coverage: view("coverage", { status: "queued", canRequest: false }),
      exclusions: view("exclusions", { status: "queued", canRequest: false }),
    });
    render(
      <MemoryRouter>
        <PolicyInsights target={target} />
      </MemoryRouter>,
    );
    await user.click(
      await screen.findByRole("button", { name: "Actualizar análisis" }),
    );
    expect(insights.refreshPolicyInsights).toHaveBeenCalledWith(
      "token",
      "policy-1",
      "version-1",
    );
    expect(await screen.findAllByText("En proceso")).toHaveLength(2);
    // «Revisar si ya terminó» solo lee: no pide otro análisis.
    await user.click(
      screen.getByRole("button", { name: "Revisar si ya terminó" }),
    );
    expect(insights.getPolicyInsights).toHaveBeenCalledTimes(2);
    expect(insights.refreshPolicyInsights).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ status: "ready" as const, stale: true }, "Desactualizado"],
    [
      {
        status: "waiting_user" as const,
        reason: "NOT_CONFIRMED" as const,
        data: null,
      },
      "Requiere su confirmación",
    ],
    [
      {
        status: "unavailable" as const,
        reason: "NO_SOURCES" as const,
        data: null,
      },
      "Sin información suficiente",
    ],
    [
      {
        status: "waiting_user" as const,
        reason: "CONSENT_REQUIRED" as const,
        data: null,
      },
      "Requiere su autorización",
    ],
  ])("presenta el estado %j como «%s»", async (overrides, label) => {
    jest.mocked(insights.getPolicyInsights).mockResolvedValue(
      policyInsights({
        coverage: view("coverage", {
          data: profile("Cubre hospitalización."),
          ...overrides,
        }),
      }),
    );
    render(
      <MemoryRouter>
        <PolicyInsights target={target} />
      </MemoryRouter>,
    );
    expect(await screen.findByText(label)).toBeInTheDocument();
    if (overrides.reason === "CONSENT_REQUIRED")
      expect(
        screen.getByRole("link", { name: /Centro de Privacidad/ }),
      ).toHaveAttribute("href", "/asegurado/privacidad");
  });

  it("explica el fallo de la lectura y permite reintentar", async () => {
    const user = userEvent.setup();
    jest
      .mocked(insights.getPolicyInsights)
      .mockRejectedValueOnce(new Error("sin red"));
    render(
      <MemoryRouter>
        <PolicyInsights target={target} />
      </MemoryRouter>,
    );
    await user.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Cubre hospitalización.")).toBeVisible();
  });
});

describe("revisión documental en Mis documentos", () => {
  const doc = {
    id: "doc-1",
    classification: "personal_private",
    category: "invoice",
    filename: "factura.pdf",
    mimeType: "application/pdf",
    sizeBytes: 1024,
    sha256: "a".repeat(64),
    status: "ready",
    processingStatus: null,
    createdAt: "2026-12-01T00:00:00.000Z",
  };
  it("muestra el estado de revisión de cada documento y enlaza con Reembolsos", async () => {
    jest
      .mocked(insurance.listDocuments)
      .mockResolvedValue({ documents: [doc] } as never);
    jest.mocked(insights.getDocumentInsights).mockResolvedValue({
      items: [
        {
          documentId: "doc-1",
          context: { type: "claim", claimId: "c-1" },
          status: "ready",
          reviewedAt: "2026-12-05T15:00:00.000Z",
        },
      ],
    });
    render(
      <MemoryRouter>
        <DocumentsPage />
      </MemoryRouter>,
    );
    const item = (await screen.findByText("factura.pdf")).closest("li")!;
    expect(await within(item).findByText("Revisado")).toBeInTheDocument();
    expect(
      within(item).getByRole("link", { name: /reembolsos/i }),
    ).toHaveAttribute("href", "/asegurado/reembolsos");
  });

  it("no se rompe si no se pudo consultar la revisión", async () => {
    jest
      .mocked(insurance.listDocuments)
      .mockResolvedValue({ documents: [doc] } as never);
    jest
      .mocked(insights.getDocumentInsights)
      .mockRejectedValue(new Error("sin red"));
    render(
      <MemoryRouter>
        <DocumentsPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText("factura.pdf")).toBeInTheDocument();
    expect(screen.queryByText(/Revisión documental/)).toBeNull();
  });
});

describe("navegación M05 de Agentes IA", () => {
  it("figura en el menú y en las rutas del asegurado", () => {
    const labels = NAVIGATION.insured.flatMap((group) =>
      group.items.map((item) => item.label),
    );
    expect(labels).toContain("Agentes IA");
    expect(labels).toContain("SeguroChat");
    expect(labels).toContain("Mis beneficios");
    expect(labels).toContain("Estimar costos");
    expect(labels).toContain("Preanálisis de cobertura");
    expect(ROLE_ROUTES.insured).toContain("/asegurado/agentes");
    expect(ROLE_ROUTES.insured).toContain("/asegurado/beneficios");
    expect(ROLE_ROUTES.insured).toContain("/asegurado/estimar-costos");
  });
});
