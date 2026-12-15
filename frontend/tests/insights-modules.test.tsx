// Análisis con IA dentro de cada módulo: pólizas, estimación, documentos y redirección de la
// antigua ruta «Agentes IA». Datos sintéticos; los servicios están simulados.
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import PolicyInsights from "../src/components/insights/PolicyInsights";
import { NAVIGATION } from "../src/components/private/navigation";
import { ROLE_ROUTES } from "../src/routes/roleRoutes";
import * as intelligence from "../src/services/intelligenceService";

const mockAuthHook = jest.fn();
jest.mock("../src/auth/useAuth", () => ({ useAuth: () => mockAuthHook() }));
jest.mock("../src/services/intelligenceService");
jest.mock("../src/services/insuranceService");
jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

const target = { policyId: "policy-1", versionId: "version-1" };
const analysis: intelligence.Analysis = {
  status: "succeeded",
  attempts: 1,
  attemptsLimit: 3,
  attemptsExhausted: false,
  errorCode: null,
  confirmed: true,
  policyVersion: { id: "version-1", versionNumber: 1 },
  mode: "none",
  readerVersion: "deterministic-reader.v3",
  readerStale: false,
  model: null,
  analyzedAt: "2026-12-11T16:00:00.000Z",
  summary: [],
  processing: null,
  clauses: [
    {
      id: "c-1",
      clauseType: "coverage",
      title: "Hospitalización",
      sectionRef: "4.1",
      pageNumber: 2,
      quote: "Cobertura de hospitalización",
      amount: null,
      currency: null,
      confirmed: true,
      quoteVerified: true,
      row: null,
    },
    {
      id: "c-2",
      clauseType: "exclusion",
      title: "Cirugía estética",
      sectionRef: "8.1",
      pageNumber: 6,
      quote: "Se excluye cirugía estética.",
      amount: null,
      currency: null,
      confirmed: true,
      quoteVerified: true,
      row: null,
    },
  ],
};

beforeEach(() => {
  jest.resetAllMocks();
  mockAuthHook.mockReturnValue({
    user: { id: "u-1", fullName: "Persona", role: "insured" },
    authorized: (operation: (token: string) => Promise<unknown>) =>
      operation("token"),
  });
  jest.mocked(intelligence.refreshPolicyAnalysis).mockResolvedValue(analysis);
});

describe("coberturas y exclusiones en la póliza", () => {
  it("muestra lectura automática con citas, sin presentarla como resultado simulado", async () => {
    render(
      <MemoryRouter>
        <PolicyInsights
          target={target}
          analysis={analysis}
          onUpdated={jest.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText("Hospitalización")).toBeInTheDocument();
    expect(
      screen.getByRole("list", { name: "Coberturas encontradas en su póliza" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("list", {
        name: "Exclusiones, límites y períodos encontrados en su póliza",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText(
        "Lectura automática del documento, sin modelo de IA.",
      ),
    ).toHaveLength(2);
    expect(screen.queryByText(/Resultado simulado|Simulado/)).toBeNull();
    expect(screen.getAllByText(/Página 2/).length).toBeGreaterThan(0);
    expect(intelligence.refreshPolicyAnalysis).not.toHaveBeenCalled();
  });

  it("solo actualiza con el botón explícito", async () => {
    const user = userEvent.setup();
    const onUpdated = jest.fn();
    render(
      <MemoryRouter>
        <PolicyInsights
          target={target}
          analysis={analysis}
          onUpdated={onUpdated}
        />
      </MemoryRouter>,
    );
    await user.click(
      await screen.findByRole("button", { name: "Actualizar análisis" }),
    );
    expect(intelligence.refreshPolicyAnalysis).toHaveBeenCalledWith(
      "token",
      target,
    );
    expect(onUpdated).toHaveBeenCalledWith(analysis);
  });

  it("permite la lectura automÃ¡tica aunque el anÃ¡lisis no estÃ© confirmado", async () => {
    const user = userEvent.setup();
    const unconfirmed = {
      ...analysis,
      confirmed: false,
      status: "needs_review" as const,
    };
    const onUpdated = jest.fn();
    render(
      <MemoryRouter>
        <PolicyInsights
          target={target}
          analysis={unconfirmed}
          onUpdated={onUpdated}
        />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole("button", { name: /Actualizar/ }));

    expect(intelligence.refreshPolicyAnalysis).toHaveBeenCalledWith(
      "token",
      target,
    );
    expect(onUpdated).toHaveBeenCalledWith(analysis);
  });
});

// La revisión documental por documento ya no se muestra en Mis documentos (nueva biblioteca);
// la vista de Mis documentos se prueba en documents-library.test.tsx.

develop
describe("navegación M05 de Asistentes de IA", () => {
  it("ofrece un único acceso al catálogo y conserva las rutas de los agentes", () => {
    const items = NAVIGATION.insured.flatMap((group) => group.items);
    const labels = items.map((item) => item.label);
    expect(labels).toContain("Asistentes de IA");
    expect(labels).not.toContain("Agentes IA");
    expect(labels).not.toContain("SeguroChat");
    expect(labels).toContain("Centro de ayuda");
    const assistants = items.find((item) => item.label === "Asistentes de IA");
    expect(assistants?.to).toBe("/asegurado/agentes");
    expect(assistants?.children).toBeUndefined();

describe("navegación M05 de Agentes IA", () => {
  it("figura en el menú y en las rutas del asegurado", () => {
    const labels = NAVIGATION.insured.flatMap((group) =>
      group.items.map((item) => item.label),
    );
    // ADR 0038 (2026-12-11): M05 es el catálogo de los ocho agentes y se presenta al asegurado.
    expect(labels).toContain("Agentes IA");
    // SeguroChat figura también como acceso directo en Orientación (rediseño del portal).
    expect(labels).toContain("SeguroChat");
    expect(labels).toContain("Mis beneficios");
    expect(labels).toContain("Estimar costos");
    expect(labels).toContain("Preanálisis de cobertura");
    main
    expect(ROLE_ROUTES.insured).toContain("/asegurado/agentes");
    expect(ROLE_ROUTES.insured).toContain("/asegurado/agentes/:agentId");
    expect(ROLE_ROUTES.insured).toContain("/asegurado/copilot");
  });
});
