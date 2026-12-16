import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { useAuth } from "../src/auth/useAuth";
import { usePolicySelection } from "../src/hooks/usePolicySelection";
import PolicyBenefitsPage from "../src/pages/private/PolicyBenefitsPage";
import * as ai from "../src/services/intelligenceService";
import * as insurance from "../src/services/insuranceService";
import type { PolicySelection } from "../src/hooks/usePolicySelection";
import type { BenefitOverview } from "../src/services/intelligenceService";

jest.mock("../src/hooks/usePolicySelection", () => ({
  usePolicySelection: jest.fn(),
}));
jest.mock("../src/auth/useAuth", () => ({ useAuth: jest.fn() }));
jest.mock("../src/services/intelligenceService", () => ({
  getBenefitOverview: jest.fn(),
}));
jest.mock("../src/services/insuranceService", () => ({
  resolvePolicyBenefits: jest.fn(),
  listBenefitUsages: jest.fn(),
}));
jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

const authorized = async <T,>(callback: (token: string) => Promise<T>) =>
  callback("synthetic-token");
const selection = {
  policies: [
    {
      id: "policy-synthetic",
      policyType: "medical",
      policyNumberMasked: "Sin confirmar",
      insurerName: null,
      productName: null,
      startDate: null,
      endDate: null,
      status: "active",
    },
  ],
  versions: [],
  policyId: "policy-synthetic",
  versionId: "version-synthetic",
  error: null,
  reload: jest.fn(),
  selectPolicy: jest.fn(),
  selectVersion: jest.fn(),
} as unknown as PolicySelection;

const coverage = {
  kind: "policy_coinsurance" as const,
  percent: 90,
  outOfNetworkPercent: 70,
  page: 7,
  label: "según el coaseguro de su póliza",
};
const noUsage = { benefitId: null, registeredCount: 0 };
const overview: BenefitOverview = {
  documentData: {
    insurer: { value: "ASEGURADORA SINTÉTICA, S. A.", pageNumber: 1 },
    product: { value: "Seguro de Salud Sintético", pageNumber: 1 },
    policyNumber: { value: "••••0123", pageNumber: 1 },
    validity: {
      value: "Desde el 1 de enero de 2026 hasta el 31 de diciembre de 2026",
      pageNumber: 1,
    },
  },
  policyCoinsurance: { page: 7, quote: "q", inNetwork: 10, outOfNetwork: 30 },
  benefits: [
    {
      key: "salud-mental-p3",
      name: "Salud mental",
      page: 3,
      section: "table",
      optional: false,
      limit: {
        kind: "count",
        quantity: 20,
        unit: "sesiones",
        period: "ano",
        text: "20 sesiones por año",
      },
      conditions: ["Copago de ₡ 12 000 por sesión."],
      coverage,
      quote: "Salud mental 20 sesiones por año",
      quoteVerified: true,
      usage: { ...noUsage, used: 5, available: 15, registeredCount: 2 },
    },
    {
      key: "vacunas-p4",
      name: "Vacunas del esquema recomendado",
      page: 4,
      section: "additional",
      optional: false,
      limit: { kind: "money", text: "Hasta ₡ 150 000 por año" },
      conditions: [],
      coverage: null,
      quote: "Vacunas del esquema recomendado. Hasta ₡ 150 000 por año",
      quoteVerified: true,
      usage: { ...noUsage, used: null, available: null },
    },
  ],
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(usePolicySelection).mockReturnValue(selection);
  jest
    .mocked(useAuth)
    .mockReturnValue({ authorized } as ReturnType<typeof useAuth>);
  jest.mocked(insurance.listBenefitUsages).mockResolvedValue({ usages: [] });
  jest.mocked(insurance.resolvePolicyBenefits).mockResolvedValue({
    sources: { status: "insufficient_evidence", conflicts: [], uncertain: [] },
    benefits: [],
  });
});

const renderPage = () =>
  render(
    <MemoryRouter>
      <PolicyBenefitsPage />
    </MemoryRouter>,
  );

test("el encabezado sale del análisis y no muestra textos de dato faltante", async () => {
  jest.mocked(ai.getBenefitOverview).mockResolvedValue(overview);
  renderPage();
  expect(
    await screen.findByText("ASEGURADORA SINTÉTICA, S. A."),
  ).toBeInTheDocument();
  expect(screen.getByText(/Seguro de Salud Sintético/)).toBeInTheDocument();
  expect(screen.getByText(/Póliza ••••0123/)).toBeInTheDocument();
  expect(screen.getByText(/Vigencia: Desde el 1 de enero/)).toBeInTheDocument();
  for (const text of [
    "Aseguradora no registrada",
    "Sin confirmar",
    "No consta la vigencia",
  ])
    expect(screen.queryByText(new RegExp(text))).not.toBeInTheDocument();
});

test("tarjeta de sesiones: contratadas, utilizadas y disponibles; cita verificada con página", async () => {
  jest.mocked(ai.getBenefitOverview).mockResolvedValue(overview);
  renderPage();
  const card = (await screen.findByText("Salud mental")).closest("article")!;
  const figures = within(card);
  expect(figures.getByText("20 sesiones por año")).toBeInTheDocument();
  expect(figures.getByText("Contratadas").nextSibling).toHaveTextContent("20");
  expect(figures.getByText("Utilizadas").nextSibling).toHaveTextContent("5");
  expect(
    figures.getByText("Disponibles estimadas").nextSibling,
  ).toHaveTextContent("15");
  expect(figures.getByRole("progressbar")).toHaveAttribute(
    "aria-valuenow",
    "5",
  );
  expect(figures.getByText("90 %")).toBeInTheDocument();
  expect(
    figures.getByText("según el coaseguro de su póliza"),
  ).toBeInTheDocument();
  expect(figures.getByText(/Cita verificada · página 3/)).toBeInTheDocument();
});

test("límite en dinero: muestra el monto y no la barra; sin porcentaje no lo inventa", async () => {
  jest.mocked(ai.getBenefitOverview).mockResolvedValue(overview);
  renderPage();
  const card = (
    await screen.findByText("Vacunas del esquema recomendado")
  ).closest("article")!;
  expect(within(card).getByText("Hasta ₡ 150 000 por año")).toBeInTheDocument();
  expect(within(card).queryByRole("progressbar")).not.toBeInTheDocument();
  expect(within(card).queryByText("Contratadas")).not.toBeInTheDocument();
  expect(within(card).getByText("No consta")).toBeInTheDocument();
  expect(within(card).getByText(/página 4/)).toBeInTheDocument();
});

test("sin límite propio: muestra la primera condición del documento y no «No consta»", async () => {
  jest.mocked(ai.getBenefitOverview).mockResolvedValue({
    ...overview,
    benefits: [
      {
        ...overview.benefits[1],
        key: "cirugia-p4",
        name: "Cirugía",
        limit: null,
        conditions: [
          "Incluye: Honorarios de cirujano y anestesiólogo",
          "Autorización previa para cirugía programada.",
        ],
      },
      {
        ...overview.benefits[1],
        key: "sin-datos-p4",
        name: "Beneficio sin datos",
        limit: null,
        conditions: ["Incluye: Algo que el documento solo describe"],
      },
    ],
  });
  renderPage();
  const surgery = (await screen.findByText("Cirugía")).closest("article")!;
  expect(within(surgery).getByText("Condición")).toBeInTheDocument();
  expect(
    within(surgery).getByText("Autorización previa para cirugía programada."),
  ).toBeInTheDocument();
  expect(within(surgery).queryByText(/Honorarios/)).not.toBeInTheDocument();
  // Sin ninguna condición propia, lo que no consta se dice tal cual.
  const empty = screen.getByText("Beneficio sin datos").closest("article")!;
  expect(
    within(empty).getByText("No consta en el documento"),
  ).toBeInTheDocument();
});

test("indicadores calculados con los beneficios leídos y abre las condiciones", async () => {
  jest.mocked(ai.getBenefitOverview).mockResolvedValue(overview);
  renderPage();
  await screen.findByText("Salud mental");
  const summary = screen.getByLabelText("Resumen");
  expect(
    within(summary).getByText("Beneficios contratados").nextSibling,
  ).toHaveTextContent("2");
  expect(
    within(summary).getByText("Con seguimiento").nextSibling,
  ).toHaveTextContent("1");
  expect(
    within(summary).getByText("Pendientes de confirmar").nextSibling,
  ).toHaveTextContent("0");
  fireEvent.click(
    screen.getAllByRole("button", { name: /Ver condiciones/ })[0],
  );
  const dialog = screen.getByRole("dialog");
  expect(dialog).toHaveTextContent("Copago de ₡ 12 000 por sesión.");
  expect(dialog).toHaveTextContent("Cita verificada · página 3");
});

test("sin beneficios: estado vacío con el botón «Analizar mi póliza»", async () => {
  jest
    .mocked(ai.getBenefitOverview)
    .mockResolvedValue({ ...overview, benefits: [] });
  renderPage();
  expect(
    await screen.findByText(/Todavía no encontramos beneficios/),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "Analizar mi póliza" }),
  ).toHaveAttribute(
    "href",
    "/asegurado/polizas/policy-synthetic/analisis?versionId=version-synthetic",
  );
});

test("si el documento no trae la aseguradora dice «No consta en el documento»", async () => {
  jest.mocked(ai.getBenefitOverview).mockResolvedValue({
    ...overview,
    documentData: null,
  });
  renderPage();
  await screen.findByText("Salud mental");
  expect(
    screen.getAllByText(/No consta en el documento/).length,
  ).toBeGreaterThan(0);
});

test("muestra error de lectura sin datos de ejemplo", async () => {
  jest
    .mocked(ai.getBenefitOverview)
    .mockRejectedValue(new Error("sin conexión"));
  renderPage();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No pudimos consultar los beneficios.",
  );
  expect(screen.queryByText("Salud mental")).not.toBeInTheDocument();
});
