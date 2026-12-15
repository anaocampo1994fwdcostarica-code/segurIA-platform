import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { useAuth } from "../src/auth/useAuth";
import PreAnalysisPage from "../src/pages/private/PreAnalysisPage";
import * as insurance from "../src/services/insuranceService";
import * as pre from "../src/services/preanalysisService";
import type {
  PreanalysisResult,
  PreanalysisSetup,
} from "../src/services/preanalysisService";

jest.mock("../src/auth/useAuth", () => ({ useAuth: jest.fn() }));
jest.mock("../src/services/preanalysisService", () => ({
  getPreanalysisSetup: jest.fn(),
  runPreanalysis: jest.fn(),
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
const policy = (id: string) => ({
  id,
  policyType: "medical",
  policyNumberMasked: "Sin confirmar",
  insurerName: null,
  currentVersion: { id: `${id}-v`, document: { filename: "poliza.pdf" } },
});
const setup = (extra: Partial<PreanalysisSetup> = {}): PreanalysisSetup => ({
  policyId: "p1",
  versionId: "p1-v",
  readable: true,
  demo: true,
  documentData: {
    insurer: { value: "ASEGURADORA SINTÉTICA" },
    product: null,
    policyNumber: { value: "••••0123" },
  },
  analysis: { status: "succeeded", confirmed: true },
  services: [
    {
      key: "examenes-p3",
      label: "Exámenes de laboratorio y gabinete",
      source: "benefit",
      page: 3,
      optional: false,
    },
    {
      key: "auth-resonancias",
      label: "Resonancias",
      source: "authorization",
      page: 6,
      optional: false,
    },
  ],
  ...extra,
});
const cite = (page: number, quote: string) => ({ page, quote });
const result = (extra: Partial<PreanalysisResult> = {}): PreanalysisResult => ({
  policyId: "p1",
  versionId: "p1-v",
  policy: {
    insurer: "ASEGURADORA SINTÉTICA",
    policyNumber: "••••0123",
    validity: null,
    demo: true,
  },
  situation: {
    service: "Resonancia magnética",
    stage: "before",
    date: "2026-12-15",
    text: "Solicitada por mi médico.",
  },
  coverage: {
    status: "related",
    statement:
      "«Resonancia magnética» no consta como beneficio específico en su póliza. Sin embargo, el beneficio «Exámenes de laboratorio y gabinete» lo menciona (página 3).",
    benefit: null,
    related: [
      {
        key: "examenes-p3",
        name: "Exámenes de laboratorio y gabinete",
        page: 3,
      },
    ],
    citations: [
      cite(
        3,
        "Con orden médica. Resonancia y TAC requieren autorización previa.",
      ),
    ],
  },
  restrictions: {
    exclusions: [],
    waitingPeriods: [],
    benefitConditions: [],
    note: "Ninguna exclusión del documento menciona expresamente este servicio.",
    exclusionsListed: 13,
    exclusionsPage: 5,
  },
  authorization: {
    status: "required",
    statement:
      "Sí: su documento indica que debe solicitar autorización previa al menos 3 días hábiles antes de este servicio. Si no se solicita, la aseguradora puede reducir el pago en un 30 %.",
    leadDays: 3,
    reductionPercent: 30,
    citations: [
      cite(6, "9.2 Solicitar autorización previa al menos 3 días hábiles"),
    ],
    referral: {
      status: "stated",
      statements: [
        { text: "Con orden médica.", ...cite(3, "Con orden médica.") },
      ],
    },
  },
  documents: {
    forReimbursement: [
      {
        title: "Formulario de reclamo completo y firmado",
        ...cite(6, "10.1 Formulario"),
        onFile: [],
        status: "missing",
      },
      {
        title: "Informe médico con diagnóstico",
        ...cite(6, "10.3 Informe"),
        onFile: [{ id: "d1", filename: "informe.pdf" }],
        status: "possible_on_file",
      },
    ],
    forAuthorization: [],
    note: "La coincidencia con Mis documentos se hace por el nombre del archivo.",
  },
  payments: {
    network: true,
    inNetwork: {
      title: "Dentro de la red · pago directo",
      statement: "Presente su carnet.",
      citations: [cite(6, "9.1 Presentar el carnet")],
    },
    outOfNetwork: {
      title: "Fuera de la red · reembolso",
      statement: "Presente el reclamo dentro de 90 días naturales.",
      citations: [cite(6, "Para servicios fuera de la red")],
    },
  },
  steps: [
    {
      order: 1,
      text: "Solicite la autorización previa a su aseguradora.",
      ...cite(6, "9.2"),
    },
    { order: 2, text: "Presente el reclamo dentro de 90 días naturales." },
  ],
  deadlines: [
    {
      label: "Presentar el reclamo",
      text: "Dentro de 90 días naturales.",
      ...cite(6, "dentro de los 90 días"),
    },
  ],
  abstentions: [
    "El documento no detalla qué documentos presentar para solicitar la autorización previa.",
  ],
  disclaimer: "Orientación basada en su documento.",
  ...extra,
});

beforeEach(() => {
  jest.clearAllMocks();
  jest
    .mocked(useAuth)
    .mockReturnValue({ authorized } as ReturnType<typeof useAuth>);
  jest
    .mocked(insurance.listPolicies)
    .mockResolvedValue({ policies: [policy("p1")] } as never);
  jest.mocked(pre.getPreanalysisSetup).mockResolvedValue(setup());
  jest.mocked(pre.runPreanalysis).mockResolvedValue(result());
});
const renderPage = (path = "/asegurado/preanalisis") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <PreAnalysisPage />
    </MemoryRouter>,
  );

async function ask() {
  await screen.findByText("¿Qué necesita consultar?");
  fireEvent.change(screen.getByLabelText("Servicio médico"), {
    target: { value: "__other__" },
  });
  fireEvent.change(screen.getByLabelText("¿Qué servicio necesita?"), {
    target: { value: "Resonancia magnética" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Consultar cobertura y requisitos" }),
  );
  return screen.findByText("Resultado para su consulta");
}

test("muestra el diseño: título, descripción, seguro, formulario directo y aviso fijo", async () => {
  renderPage();
  expect(
    await screen.findByRole("heading", { name: "Preanálisis de cobertura" }),
  ).toBeInTheDocument();
  expect(
    screen.getByText(
      /Antes de recibir atención médica o solicitar un reembolso/,
    ),
  ).toBeInTheDocument();
  expect(
    await screen.findByText("Propuesta interactiva con información ficticia"),
  ).toBeInTheDocument();
  expect(screen.getByText("MI SEGURO MÉDICO")).toBeInTheDocument();
  expect(screen.getByText("ASEGURADORA SINTÉTICA")).toBeInTheDocument();
  expect(screen.getByText("Póliza ••••0123")).toBeInTheDocument();
  expect(screen.getByText("¿Qué necesita consultar?")).toBeInTheDocument();
  expect(
    screen.getByLabelText("Todavía no he recibido la atención médica"),
  ).toBeChecked();
  expect(
    screen.getByLabelText("Ya recibí la atención médica"),
  ).toBeInTheDocument();
  expect(
    screen.getByLabelText("Necesito consultar una autorización previa"),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("Fecha de atención médica")).toBeInTheDocument();
  expect(
    screen.getByLabelText("Describa brevemente su situación"),
  ).toHaveAttribute("maxlength", "300");
  expect(
    screen.getByText(
      /Orientación basada en su documento. No aprueba ni garantiza cobertura/,
    ),
  ).toBeInTheDocument();
  expect(screen.queryByText("Mis trámites")).not.toBeInTheDocument();
  expect(screen.queryByText(/versión/i)).not.toBeInTheDocument();
  expect(
    screen.queryByRole("link", { name: /Abrir preanálisis/ }),
  ).not.toBeInTheDocument();
  const services = within(screen.getByLabelText("Servicio médico"))
    .getAllByRole("option")
    .map((item) => item.textContent);
  expect(services).toEqual([
    "Exámenes de laboratorio y gabinete",
    "Resonancias",
    "Otro servicio (describirlo)",
  ]);
});

test("sin póliza de demostración no muestra la propuesta ficticia", async () => {
  jest
    .mocked(pre.getPreanalysisSetup)
    .mockResolvedValue(setup({ demo: false }));
  renderPage();
  await screen.findByText("¿Qué necesita consultar?");
  expect(
    screen.queryByText("Propuesta interactiva con información ficticia"),
  ).not.toBeInTheDocument();
});

test("consulta y muestra las secciones con su fuente y página", async () => {
  renderPage();
  await ask();
  expect(pre.runPreanalysis).toHaveBeenCalledWith(
    "token",
    "p1",
    expect.objectContaining({
      serviceText: "Resonancia magnética",
      stage: "before",
      versionId: "p1-v",
    }),
  );
  for (const title of [
    "¿Está contemplado en su póliza?",
    "Restricciones y exclusiones aplicables",
    "¿Requiere referencia médica o autorización previa?",
    "Documentos necesarios",
    "Pagos: directo o reembolso según la red",
    "Pasos a seguir",
    "Plazos",
    "Lo que su documento no indica",
  ])
    expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
  expect(
    screen.getByText(/no consta como beneficio específico en su póliza/),
  ).toBeInTheDocument();
  expect(screen.getByText(/al menos 3 días hábiles antes/)).toBeInTheDocument();
  expect(screen.getByText(/reducir el pago en un 30 %/)).toBeInTheDocument();
  expect(
    screen.getAllByText(/Fuente: póliza · Página 6/).length,
  ).toBeGreaterThan(0);
  expect(screen.getByText("No consta en Mis documentos")).toBeInTheDocument();
  expect(
    screen.getByText(/Posible en Mis documentos: informe.pdf/),
  ).toBeInTheDocument();
  expect(
    screen.getByText(/Que no aparezca no significa que no esté cubierto/),
  ).toBeInTheDocument();
});

test("los accesos contextuales conservan póliza, servicio y datos del preanálisis", async () => {
  renderPage();
  await ask();
  expect(screen.getByRole("link", { name: "Estimar costos" })).toHaveAttribute(
    "href",
    "/asegurado/estimar-costos?policyId=p1&versionId=p1-v&serviceKey=examenes-p3",
  );
  expect(screen.getByRole("link", { name: "Red de atención" })).toHaveAttribute(
    "href",
    "/asegurado/proveedores?service=Resonancia%20magn%C3%A9tica",
  );
  const claim = screen
    .getByRole("link", { name: "Reembolsos" })
    .getAttribute("href")!;
  expect(claim).toContain("policyId=p1");
  expect(claim).toContain("eventDate=2026-12-15");
  expect(claim).toContain("title=Resonancia%20magn%C3%A9tica");
  expect(
    screen.getByRole("link", { name: "Consultar a SeguroChat" }),
  ).toHaveAttribute("href", "/asegurado/copilot?policyId=p1&versionId=p1-v");
});

test("la etapa se envía y el resultado anterior se descarta al cambiar la consulta", async () => {
  renderPage();
  await screen.findByText("¿Qué necesita consultar?");
  fireEvent.click(screen.getByLabelText("Ya recibí la atención médica"));
  fireEvent.click(
    screen.getByRole("button", { name: "Consultar cobertura y requisitos" }),
  );
  await screen.findByText("Resultado para su consulta");
  expect(pre.runPreanalysis).toHaveBeenCalledWith(
    "token",
    "p1",
    expect.objectContaining({ stage: "after", serviceKey: "examenes-p3" }),
  );
  fireEvent.click(
    screen.getByLabelText("Necesito consultar una autorización previa"),
  );
  await waitFor(() =>
    expect(
      screen.queryByText("Resultado para su consulta"),
    ).not.toBeInTheDocument(),
  );
});

test("exige describir el servicio cuando elige «otro»", async () => {
  renderPage();
  await screen.findByText("¿Qué necesita consultar?");
  fireEvent.change(screen.getByLabelText("Servicio médico"), {
    target: { value: "__other__" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Consultar cobertura y requisitos" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Describa el servicio",
  );
  expect(pre.runPreanalysis).not.toHaveBeenCalled();
});

test("un servicio sin información dice «No consta como beneficio específico» y no «no está cubierto»", async () => {
  jest.mocked(pre.runPreanalysis).mockResolvedValue(
    result({
      coverage: {
        status: "not_specific",
        statement:
          "«Trasplante» no consta como beneficio específico en su póliza. Esto no significa que no esté cubierto: confirme con su aseguradora.",
        benefit: null,
        related: [],
        citations: [],
      },
    }),
  );
  renderPage();
  await ask();
  expect(
    screen.getByText(/no consta como beneficio específico en su póliza/),
  ).toBeInTheDocument();
  expect(
    screen.queryByText(/está excluido|no está cubierto\./i),
  ).not.toBeInTheDocument();
});

test("un error del servidor (p. ej. datos personales) se muestra sin romper la pantalla", async () => {
  jest.mocked(pre.runPreanalysis).mockRejectedValue(new Error("sin conexión"));
  renderPage();
  await screen.findByText("¿Qué necesita consultar?");
  fireEvent.click(
    screen.getByRole("button", { name: "Consultar cobertura y requisitos" }),
  );
  expect(await screen.findByRole("alert")).toBeInTheDocument();
});

test("póliza sin texto legible: explica el motivo y ofrece el enlace", async () => {
  jest
    .mocked(pre.getPreanalysisSetup)
    .mockResolvedValue(setup({ readable: false, services: [] }));
  renderPage();
  expect(
    await screen.findByText("No pudimos leer el texto de su póliza"),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "Revisar en Analizar mi póliza" }),
  ).toHaveAttribute("href", "/asegurado/polizas/p1/analisis?versionId=p1-v");
});

test("con varias pólizas elige la que tiene servicios y análisis confirmado", async () => {
  jest
    .mocked(insurance.listPolicies)
    .mockResolvedValue({ policies: [policy("p0"), policy("p1")] } as never);
  jest
    .mocked(pre.getPreanalysisSetup)
    .mockImplementation(async (_t, id) =>
      id === "p0"
        ? setup({ policyId: "p0", versionId: "p0-v", services: [] })
        : setup(),
    );
  renderPage();
  expect(
    await screen.findByText("ASEGURADORA SINTÉTICA", { selector: "h2" }),
  ).toBeInTheDocument();
  expect(screen.getByLabelText("Servicio médico")).toBeInTheDocument();
});

test("rechaza datos personales en la descripción antes de enviarla", async () => {
  renderPage();
  await screen.findByText("¿Qué necesita consultar?");
  fireEvent.change(screen.getByLabelText("Describa brevemente su situación"), {
    target: { value: "Escríbame a ana@example.test" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Consultar cobertura y requisitos" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No incluya datos personales",
  );
  expect(pre.runPreanalysis).not.toHaveBeenCalled();
});
