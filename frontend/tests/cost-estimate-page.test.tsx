import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { useAuth } from "../src/auth/useAuth";
import { normalizeMoney } from "../src/components/cost/costFormat";
import CostEstimatePage from "../src/pages/private/CostEstimatePage";
import * as ai from "../src/services/intelligenceService";
import * as costs from "../src/services/costService";
import * as insurance from "../src/services/insuranceService";
import type {
  CostCondition,
  CostResolution,
  CostSetup,
} from "../src/services/costService";

jest.mock("../src/auth/useAuth", () => ({ useAuth: jest.fn() }));
jest.mock("../src/services/costService", () => ({
  getCostSetup: jest.fn(),
  getCostConditions: jest.fn(),
  calculateCost: jest.fn(),
  getCostHistory: jest.fn(),
  explainCost: jest.fn(),
}));
jest.mock("../src/services/intelligenceService", () => ({
  getAiConsent: jest.fn(),
  setAiConsent: jest.fn(),
}));
jest.mock("../src/services/insuranceService", () => ({
  listPolicies: jest.fn(),
}));
jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

const authorized = async <T,>(callback: (token: string) => Promise<T>) =>
  callback("token");
const policy = (id: string, insurer: string | null) => ({
  id,
  policyType: "medical",
  policyNumberMasked: "Sin confirmar",
  insurerName: insurer,
  currentVersion: { id: `${id}-v`, document: { filename: "poliza.pdf" } },
});
const setup = (extra: Partial<CostSetup> = {}): CostSetup => ({
  policyId: "p1",
  versionId: "p1-v",
  readable: true,
  demo: true,
  currency: "CRC",
  documentData: {
    insurer: { value: "ASEGURADORA SINTÉTICA, S. A." },
    product: null,
    policyNumber: { value: "••••0123" },
  },
  validity: null,
  analysis: { status: "succeeded", confirmed: true },
  networks: true,
  services: [
    {
      key: "cirugia",
      name: "Cirugía ambulatoria",
      page: 3,
      optional: false,
      limit: null,
    },
    {
      key: "lentes",
      name: "Lentes opcionales",
      page: 4,
      optional: true,
      limit: null,
    },
  ],
  ...extra,
});
const condition = (
  key: CostCondition["key"],
  extra: Partial<CostCondition> = {},
): CostCondition => ({
  key,
  label: {
    coverage: "Cobertura",
    coinsurance: "Coaseguro",
    tariff: "Tarifa reconocida",
    deductible: "Deducible pendiente",
    copay: "Copago adicional",
  }[key],
  status: "identified",
  value: null,
  text: null,
  page: 1,
  quote: "cita literal",
  userEntered: false,
  contractual: null,
  ...extra,
});
const resolution = (extra: Partial<CostResolution> = {}): CostResolution => ({
  ready: true,
  partial: false,
  conditions: [
    condition("coverage", { value: 90 }),
    condition("coinsurance", { value: 10 }),
    condition("tariff", {
      status: "not_found",
      page: null,
      quote: null,
      text: "No consta en el documento.",
    }),
    condition("deductible", { value: 15_000_000 }),
    condition("copay", { status: "not_applicable", page: null, quote: null }),
  ],
  missing: [],
  warnings: ["Su póliza no indica una tarifa reconocida."],
  calculation: null,
  serviceName: "Cirugía ambulatoria",
  currency: "CRC",
  ...extra,
});

beforeEach(() => {
  jest.clearAllMocks();
  jest
    .mocked(useAuth)
    .mockReturnValue({ authorized } as ReturnType<typeof useAuth>);
  jest
    .mocked(insurance.listPolicies)
    .mockResolvedValue({ policies: [policy("p1", null)] } as never);
  jest.mocked(costs.getCostSetup).mockResolvedValue(setup());
  jest.mocked(costs.getCostConditions).mockResolvedValue(resolution());
  jest
    .mocked(costs.getCostHistory)
    .mockResolvedValue({ calculated: [], incomplete: [] });
});
const renderPage = () =>
  render(
    <MemoryRouter>
      <CostEstimatePage />
    </MemoryRouter>,
  );

test("muestra el diseño: seguro, servicios de la póliza, condiciones con fuente y nota de demostración", async () => {
  renderPage();
  expect(
    await screen.findByText("ASEGURADORA SINTÉTICA, S. A."),
  ).toBeInTheDocument();
  expect(screen.getByText("Póliza ••••0123")).toBeInTheDocument();
  expect(screen.getByText("Ejemplo con datos ficticios")).toBeInTheDocument();
  expect(
    screen.getByText(
      "Descubra cuánto podría cubrir su seguro antes de recibir atención médica.",
    ),
  ).toBeInTheDocument();
  const select = screen.getByLabelText("Servicio médico");
  expect(
    within(select)
      .getAllByRole("option")
      .map((item) => item.textContent),
  ).toEqual(["Cirugía ambulatoria"]);
  expect(
    await screen.findByText("Condiciones identificadas en su póliza"),
  ).toBeInTheDocument();
  expect(await screen.findByText("90 %")).toBeInTheDocument();
  expect(screen.getByText("₡150 000")).toBeInTheDocument();
  expect(
    screen.getAllByText(/Fuente: póliza · Página 1/).length,
  ).toBeGreaterThan(0);
  expect(
    screen.getByText("Condiciones ficticias para ilustrar el diseño."),
  ).toBeInTheDocument();
  expect(screen.queryByText("Mis seguros")).not.toBeInTheDocument();
  expect(screen.queryByText(/versión/i)).not.toBeInTheDocument();
});

test("no muestra las notas de demostración con una póliza real", async () => {
  jest.mocked(costs.getCostSetup).mockResolvedValue(setup({ demo: false }));
  renderPage();
  await screen.findByText("Condiciones identificadas en su póliza");
  expect(
    screen.queryByText("Ejemplo con datos ficticios"),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByText("Condiciones ficticias para ilustrar el diseño."),
  ).not.toBeInTheDocument();
});

test("calcula en reembolso: adelanto, reembolso, gasto final y desglose", async () => {
  jest.mocked(costs.calculateCost).mockResolvedValue({
    ...resolution({
      calculation: {
        currency: "CRC",
        modality: "out",
        amount: "100000.00",
        recognizedAmount: "70000.00",
        advance: "100000.00",
        insurerPays: "56000.00",
        patientPays: "44000.00",
        lines: [
          { key: "excess", amount: "30000.00" },
          { key: "coinsurance", amount: "14000.00" },
        ],
        share: 56,
      },
    }),
    id: "r1",
    createdAt: "2026-12-11T12:00:00.000Z",
    status: "calculated",
  });
  renderPage();
  await screen.findByText("90 %");
  fireEvent.change(screen.getByLabelText("Modalidad"), {
    target: { value: "out" },
  });
  fireEvent.change(screen.getByLabelText(/Costo del servicio/), {
    target: { value: "100 000" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Calcular estimación" }));
  const result = await screen.findByLabelText("Resultado de su estimación", {
    selector: "section",
  });
  expect(
    within(result).getByText("Monto que debo adelantar"),
  ).toBeInTheDocument();
  expect(within(result).getByText("Reembolso estimado")).toBeInTheDocument();
  expect(within(result).getByText("₡56 000")).toBeInTheDocument();
  expect(within(result).getAllByText("₡44 000").length).toBe(2);
  expect(
    within(result).getByText("Exceso sobre la tarifa reconocida"),
  ).toBeInTheDocument();
  expect(within(result).getByText("Coaseguro a su cargo")).toBeInTheDocument();
  expect(
    within(result).getByText(/Estimación orientativa/),
  ).toBeInTheDocument();
  expect(costs.calculateCost).toHaveBeenCalledWith(
    "token",
    "p1",
    expect.objectContaining({
      amount: "100000",
      modality: "out",
      serviceKey: "cirugia",
    }),
  );
});

test("dentro de la red no pide adelantar nada", async () => {
  jest.mocked(costs.calculateCost).mockResolvedValue({
    ...resolution({
      calculation: {
        currency: "CRC",
        modality: "in",
        amount: "2000000.00",
        recognizedAmount: "2000000.00",
        advance: null,
        insurerPays: "1665000.00",
        patientPays: "335000.00",
        lines: [
          { key: "deductible", amount: "150000.00" },
          { key: "coinsurance", amount: "185000.00" },
        ],
        share: 83.25,
      },
    }),
    id: "r2",
    createdAt: "2026-12-11T12:00:00.000Z",
    status: "calculated",
  });
  renderPage();
  await screen.findByText("90 %");
  fireEvent.change(screen.getByLabelText(/Costo del servicio/), {
    target: { value: "2000000" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Calcular estimación" }));
  const result = await screen.findByLabelText("Resultado de su estimación", {
    selector: "section",
  });
  expect(
    within(result).queryByText("Monto que debo adelantar"),
  ).not.toBeInTheDocument();
  expect(within(result).getAllByText("₡335 000").length).toBe(2);
});

test("exige un costo válido antes de calcular", async () => {
  renderPage();
  await screen.findByText("90 %");
  fireEvent.click(screen.getByRole("button", { name: "Calcular estimación" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Indique el costo",
  );
  expect(costs.calculateCost).not.toHaveBeenCalled();
});

test("información faltante: dice qué falta, por qué y qué hacer, sin el mensaje genérico", async () => {
  jest.mocked(costs.getCostConditions).mockResolvedValue(
    resolution({
      ready: false,
      missing: [
        {
          key: "tariff",
          title: "Tarifa reconocida",
          why: "Su póliza no la indica y no se puede suponer que la aseguradora reconoce todo el monto facturado.",
          state: "not_in_document",
          userCanEnter: {
            field: "recognizedTariff",
            alternative: "assumeBilledAsRecognized",
          },
        },
      ],
    }),
  );
  renderPage();
  expect(
    await screen.findByText("Para estimar este gasto falta información"),
  ).toBeInTheDocument();
  expect(
    screen.getByText(/no se puede suponer que la aseguradora reconoce/),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "Revisar en Analizar mi póliza" }),
  ).toHaveAttribute("href", "/asegurado/polizas/p1/analisis?versionId=p1-v");
  expect(
    screen.getByRole("link", { name: "Ver Mis beneficios" }),
  ).toHaveAttribute("href", "/asegurado/beneficios?policyId=p1&versionId=p1-v");
  expect(screen.queryByText(/Falta: deducible/)).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Ingresar el dato yo mismo" }),
  ).toBeInTheDocument();
  expect(
    screen.getByLabelText("Tarifa reconocida por la aseguradora"),
  ).toBeInTheDocument();
});

test("los datos que ingresa la persona se envían como tales y se rotulan", async () => {
  renderPage();
  await screen.findByText("90 %");
  fireEvent.change(
    screen.getByLabelText("Tarifa reconocida por la aseguradora"),
    { target: { value: "70000" } },
  );
  fireEvent.change(
    screen.getByLabelText("Deducible pendiente", { selector: "input" }),
    { target: { value: "0" } },
  );
  await waitFor(() =>
    expect(costs.getCostConditions).toHaveBeenLastCalledWith(
      "token",
      "p1",
      expect.objectContaining({
        recognizedTariff: "70000",
        deductiblePending: "0",
      }),
    ),
  );
});

test("una póliza sin servicios legibles explica el motivo y ofrece enlaces", async () => {
  jest.mocked(costs.getCostSetup).mockResolvedValue(
    setup({
      services: [],
      analysis: { status: "not_started", confirmed: false },
    }),
  );
  renderPage();
  expect(
    await screen.findByText("No encontramos servicios en su póliza"),
  ).toBeInTheDocument();
  expect(screen.getByText(/aún no se ha analizado/)).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "Ver Mis beneficios" }),
  ).toBeInTheDocument();
});

test("con varias pólizas se elige la que tiene servicios y análisis confirmado", async () => {
  jest.mocked(insurance.listPolicies).mockResolvedValue({
    policies: [policy("p0", null), policy("p1", null)],
  } as never);
  jest
    .mocked(costs.getCostSetup)
    .mockImplementation(async (_token, policyId) =>
      policyId === "p0"
        ? setup({ policyId: "p0", versionId: "p0-v", services: [] })
        : setup(),
    );
  renderPage();
  expect(
    await screen.findByText("ASEGURADORA SINTÉTICA, S. A."),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("Servicio médico")).toBeInTheDocument();
});

test("historial: lo calculado separado de los intentos incompletos y sin contar como gasto", async () => {
  jest.mocked(costs.getCostHistory).mockResolvedValue({
    calculated: [
      {
        id: "h1",
        createdAt: "2026-12-10T12:00:00.000Z",
        serviceName: "Cirugía ambulatoria",
        serviceDate: "2026-12-10",
        modality: "in",
        currency: "CRC",
        amount: "2000000.00",
        insurerPays: "1665000.00",
        patientPays: "335000.00",
      },
    ],
    incomplete: [
      {
        id: "h2",
        createdAt: "2026-12-09T12:00:00.000Z",
        serviceName: null,
        missing: ["Tarifa reconocida"],
      },
    ],
  });
  renderPage();
  const history = (await screen.findByText("Estimaciones anteriores")).closest(
    "section",
  )!;
  expect(within(history).getByText("Cirugía ambulatoria")).toBeInTheDocument();
  expect(within(history).getByText(/A su cargo ₡335 000/)).toBeInTheDocument();
  expect(
    within(history).getByText(/Intentos incompletos \(1\)/),
  ).toBeInTheDocument();
  expect(
    within(history).getByText(/no se contabiliza en Mis finanzas/),
  ).toBeInTheDocument();
});

test("el consentimiento de IA queda como enlace discreto", async () => {
  renderPage();
  expect(
    await screen.findByRole("link", { name: /consentimiento de IA/ }),
  ).toHaveAttribute("href", "/asegurado/privacidad");
});

describe("normalizeMoney", () => {
  test.each([
    ["100000", "100000"],
    ["100 000", "100000"],
    ["₡1.500.000,50", "1500000.50"],
    ["15000,5", "15000.5"],
  ])("%s", (raw, expected) => expect(normalizeMoney(raw)).toBe(expected));
  test("rechaza lo que no es un monto", () => {
    expect(normalizeMoney("abc")).toBeNull();
    expect(normalizeMoney("")).toBeNull();
    expect(normalizeMoney("1,2,3")).toBeNull();
  });
});

describe("explicación con IA de un cálculo ya hecho", () => {
  const calculated = () =>
    jest.mocked(costs.calculateCost).mockResolvedValue({
      ...resolution({
        calculation: {
          currency: "CRC",
          modality: "in",
          amount: "100000.00",
          recognizedAmount: "100000.00",
          advance: null,
          reimbursement: null,
          insurerPays: "90000.00",
          patientPays: "10000.00",
          lines: [{ key: "coinsurance", amount: "10000.00" }],
          share: 90,
        },
      }),
      id: "r3",
      createdAt: "2026-12-11T12:00:00.000Z",
      status: "calculated",
    });
  const calculate = async () => {
    renderPage();
    await screen.findByText("90 %");
    fireEvent.change(screen.getByLabelText(/Costo del servicio/), {
      target: { value: "100000" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Calcular estimación" }),
    );
  };
  const granted = () =>
    jest.mocked(ai.getAiConsent).mockResolvedValue({
      available: true,
      granted: true,
      document: null,
      updatedAt: null,
    } as never);

  test("con autorización de IA ofrece explicar el resultado, y el cálculo no cambia", async () => {
    calculated();
    granted();
    jest.mocked(costs.explainCost).mockResolvedValue({
      status: "answered",
      mode: "live",
      explanation: ["La aseguradora pagaría ₡90 000 y usted ₡10 000."],
      citations: [
        { quote: "Coaseguro 10 %", pageNumber: 3, title: "Coaseguro" },
      ],
      disclaimer: "Explicación orientativa.",
    });
    await calculate();
    const button = await screen.findByRole("button", {
      name: "Explicar en lenguaje sencillo (IA)",
    });
    // Nada de IA hasta que la persona lo pide.
    expect(costs.explainCost).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(
      await screen.findByText(
        "La aseguradora pagaría ₡90 000 y usted ₡10 000.",
      ),
    ).toBeInTheDocument();
    expect(costs.explainCost).toHaveBeenCalledWith("token", "p1", "r3");
    expect(screen.getByText(/Su póliza, página 3/)).toBeInTheDocument();
  });

  test("si la IA falla, el cálculo se sigue mostrando y se avisa", async () => {
    calculated();
    granted();
    jest
      .mocked(costs.explainCost)
      .mockRejectedValue(new Error("proveedor caído"));
    await calculate();
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Explicar en lenguaje sencillo (IA)",
      }),
    );
    expect(
      await screen.findByText(
        /No pudimos explicar el resultado. El cálculo no cambia./,
      ),
    ).toBeInTheDocument();
    // El resultado determinista sigue a la vista.
    expect(screen.getByText("90 %")).toBeInTheDocument();
  });

  test("sin autorización de IA se muestra solo el cálculo, sin botón ni llamadas", async () => {
    calculated();
    jest.mocked(ai.getAiConsent).mockResolvedValue({
      available: true,
      granted: false,
      document: null,
      updatedAt: null,
    } as never);
    await calculate();
    expect(
      await screen.findByText(
        /Sin autorización de IA se muestra solo el cálculo/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", {
        name: "Explicar en lenguaje sencillo (IA)",
      }),
    ).not.toBeInTheDocument();
    expect(costs.explainCost).not.toHaveBeenCalled();
  });
});
