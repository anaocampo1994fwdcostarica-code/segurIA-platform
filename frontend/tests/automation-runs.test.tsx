import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthContext } from "../src/auth/useAuth";
import AutomationRuns from "../src/components/admin/AutomationRuns";
import {
  describeN8n,
  formatDuration,
} from "../src/components/admin/automationLabels";
import {
  listAutomationRuns,
  type AutomationRun,
  type AutomationRunPage,
} from "../src/services/platformService";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));
jest.mock("../src/services/platformService", () => ({
  listAutomationRuns: jest.fn(),
}));

const listMock = jest.mocked(listAutomationRuns);

const run: AutomationRun = {
  id: "run-1",
  workflow: "policy-renewals",
  status: "succeeded",
  startedAt: "2026-12-07T03:30:00.000Z",
  finishedAt: "2026-12-07T03:30:04.200Z",
  durationMs: 4200,
  correlationId: "corr-sintetica-1",
  errorCode: null,
  result: {
    selected: 5,
    created: 3,
    duplicates: 2,
    emails: { sent: 2, failed: 1, skipped: 0 },
    emailMode: "resend",
  },
};

const page = (
  items: AutomationRun[],
  extra: Partial<AutomationRunPage> = {},
): AutomationRunPage => ({
  items,
  page: 1,
  pageSize: 10,
  total: items.length,
  emailDelivery: {
    pending: 1,
    accepted: 2,
    delivered: 3,
    failed: 4,
    disabled: 5,
    simulated: 6,
  },
  ...extra,
});

function renderRuns() {
  // El contexto real entrega un `authorized` estable entre renders.
  const value = {
    authorized: async <T,>(operation: (token: string) => Promise<T>) =>
      operation("synthetic-token"),
  };
  render(
    <AuthContext.Provider value={value as never}>
      <AutomationRuns />
    </AuthContext.Provider>,
  );
}

beforeEach(() => listMock.mockReset());

test("muestra carga, fecha de Costa Rica, resultado técnico y resumen de correos", async () => {
  listMock.mockResolvedValue(page([run]));
  renderRuns();
  expect(
    screen.getByRole("status", { name: "Cargando ejecuciones" }),
  ).toBeInTheDocument();

  const heading = await screen.findByRole("heading", {
    name: "Renovaciones de pólizas",
  });
  const item = within(heading.closest("li")!);
  expect(item.getByText("Exitosa")).toBeInTheDocument();
  // 03:30 UTC del 7 de diciembre es 21:30 del 6 en Costa Rica.
  const time = heading.closest("li")!.querySelector("time")!;
  expect(time).toHaveTextContent(/06\/12\/2026 9:30/);
  expect(item.getByText("4.2 s")).toBeInTheDocument();
  expect(item.getByText("corr-sintetica-1")).toBeInTheDocument();
  expect(
    item.getByText(/Correos aceptados por el proveedor: 2/),
  ).toBeInTheDocument();
  expect(item.getByText(/Seleccionados: 5/)).toBeInTheDocument();

  for (const label of [
    "Aceptado por el proveedor",
    "Entregado",
    "Simulado",
    "Deshabilitado",
  ])
    expect(screen.getByText(label)).toBeInTheDocument();
  expect(screen.getByText(/entrega no está confirmada/)).toBeInTheDocument();
  expect(screen.getByText(/constan únicamente en n8n/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Anterior" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Siguiente" })).toBeDisabled();
});

test("filtra, pagina, mueve el foco y vuelve a la primera página al filtrar", async () => {
  const user = userEvent.setup();
  listMock.mockImplementation(async (_token, filters) =>
    page(
      [
        {
          ...run,
          status: "failed",
          result: null,
          durationMs: null,
          correlationId: null,
          errorCode: "DISPATCH_FAILED",
        },
      ],
      { page: filters?.page, total: 25 },
    ),
  );
  renderRuns();
  expect(await screen.findByText("DISPATCH_FAILED")).toBeInTheDocument();
  expect(screen.getByText("Sin identificador")).toBeInTheDocument();
  expect(screen.getByText("No disponible")).toBeInTheDocument();
  expect(screen.getByText("Página 1 de 3")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Siguiente" }));
  expect(await screen.findByText("Página 2 de 3")).toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "Historial de ejecuciones" }),
  ).toHaveFocus();
  await user.click(screen.getByRole("button", { name: "Anterior" }));
  expect(await screen.findByText("Página 1 de 3")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Siguiente" }));
  await screen.findByText("Página 2 de 3");

  await user.selectOptions(
    screen.getByLabelText("Automatización"),
    "claim-deadlines",
  );
  await user.selectOptions(
    screen.getByLabelText("Estado de la ejecución"),
    "failed",
  );
  expect(await screen.findByText("Página 1 de 3")).toBeInTheDocument();
  expect(listMock).toHaveBeenLastCalledWith("synthetic-token", {
    workflow: "claim-deadlines",
    status: "failed",
    page: 1,
    pageSize: 10,
  });
});

test("distingue el vacío sin filtros del vacío filtrado", async () => {
  const user = userEvent.setup();
  listMock.mockResolvedValue(page([]));
  renderRuns();
  expect(
    await screen.findByText(/Todavía no hay ejecuciones/),
  ).toBeInTheDocument();
  await user.selectOptions(
    screen.getByLabelText("Estado de la ejecución"),
    "running",
  );
  expect(
    await screen.findByText(/coincidan con los filtros/),
  ).toBeInTheDocument();
});

test("ofrece reintentar tras un error", async () => {
  const user = userEvent.setup();
  listMock
    .mockRejectedValueOnce(new Error("sintético"))
    .mockResolvedValue(
      page([{ ...run, status: "running", result: null, durationMs: null }]),
    );
  renderRuns();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No pudimos cargar las ejecuciones.",
  );
  await user.click(screen.getByRole("button", { name: "Reintentar" }));
  expect(await screen.findByText("Aún sin resultado")).toBeInTheDocument();
});

test("traduce el estado de n8n y formatea duraciones", () => {
  expect(describeN8n("configured_without_runs")).toMatch(/sin ejecuciones/);
  expect(describeN8n("last_run_succeeded")).toBe("Última ejecución exitosa");
  expect(describeN8n("last_run_failed")).toBe("Última ejecución fallida");
  expect(describeN8n("otro")).toBe("otro");
  expect(formatDuration({ ...run, durationMs: 850 })).toBe("850 ms");
  expect(formatDuration({ ...run, durationMs: 125_000 })).toBe("2 min 5 s");
  expect(formatDuration({ ...run, durationMs: 59_990 })).toBe("1 min 0 s");
  expect(formatDuration({ ...run, status: "running", durationMs: null })).toBe(
    "En curso",
  );
});
