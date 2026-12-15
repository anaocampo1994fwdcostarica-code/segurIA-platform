import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthContext } from "../src/auth/useAuth";
import {
  describeService,
  operationLabel,
} from "../src/components/admin/integrationLabels";
import IntegrationEvents from "../src/components/admin/IntegrationEvents";
import Integrations from "../src/components/admin/Integrations";
import {
  listIntegrationEvents,
  listIntegrations,
  type IntegrationEvent,
  type IntegrationStatus,
} from "../src/services/platformService";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));
jest.mock("../src/services/platformService", () => ({
  listIntegrations: jest.fn(),
  listIntegrationEvents: jest.fn(),
}));

const statusMock = jest.mocked(listIntegrations);
const eventsMock = jest.mocked(listIntegrationEvents);

function renderWithAuth(element: React.ReactElement) {
  const value = {
    authorized: async <T,>(operation: (token: string) => Promise<T>) =>
      operation("synthetic-token"),
  };
  render(
    <AuthContext.Provider value={value as never}>
      {element}
    </AuthContext.Provider>,
  );
}

const status = (extra: Partial<IntegrationStatus> = {}): IntegrationStatus => ({
  service: "deepseek",
  configured: true,
  mode: "live",
  credentialPresent: true,
  state: "operational",
  lastSuccessAt: "2026-12-07T15:00:00.000Z",
  lastIssue: null,
  last30Days: { success: 4, failure: 1, blocked: 2 },
  ...extra,
});
const event: IntegrationEvent = {
  id: "e-1",
  service: "resend",
  operation: "password_reset",
  mode: "live",
  outcome: "failure",
  errorCode: "timeout",
  correlationId: "corr-sintetica",
  createdAt: "2026-12-07T15:00:00.000Z",
};
const page = (
  items: IntegrationEvent[],
  total = items.length,
  current = 1,
) => ({
  items,
  page: current,
  pageSize: 20,
  total,
});

beforeEach(() => {
  statusMock.mockReset();
  eventsMock.mockReset();
});

test("muestra el estado según evidencia y la configuración por separado", async () => {
  statusMock.mockResolvedValue({
    integrations: [
      status(),
      status({
        service: "resend",
        state: "error",
        deliveryWebhookEnabled: false,
        lastSuccessAt: null,
        lastIssue: {
          at: "2026-12-07T16:00:00.000Z",
          outcome: "blocked",
          errorCode: "recipient_not_allowed",
          operation: "verification",
          mode: "live",
        },
      }),
      status({
        service: "n8n",
        configured: false,
        credentialPresent: false,
        mode: "disabled",
        state: "unknown",
        last30Days: null,
      }),
    ],
  });
  renderWithAuth(<Integrations />);
  expect(
    screen.getByRole("status", { name: "Cargando integraciones" }),
  ).toBeInTheDocument();
  const card = async (name: RegExp) =>
    within((await screen.findByRole("heading", { name })).closest("li")!);
  const deepseek = await card(/DeepSeek/);
  expect(
    deepseek.getByText("Operativo según la última ejecución"),
  ).toBeInTheDocument();
  expect(
    deepseek.getByText("Configurada").nextElementSibling,
  ).toHaveTextContent("Sí");
  expect(
    deepseek.getByText("Éxitos: 4 · Fallos: 1 · Bloqueados: 2"),
  ).toBeInTheDocument();
  const resend = await card(/Resend/);
  expect(resend.getByText("Error")).toBeInTheDocument();
  expect(resend.getByText("No habilitada")).toBeInTheDocument();
  expect(resend.getByText("recipient_not_allowed")).toBeInTheDocument();
  expect(resend.getByText(/Verificación de correo/)).toBeInTheDocument();
  const n8n = await card(/n8n/);
  expect(n8n.getByText("Estado desconocido")).toBeInTheDocument();
  expect(n8n.getByText("No disponible")).toBeInTheDocument();
  expect(
    screen.getByText(/no hace llamadas a ningún proveedor/),
  ).toHaveTextContent("aceptó el mensaje, no que fue entregado");
});

test.each([
  ["disabled", "Deshabilitado"],
  ["simulated", "Simulado"],
  ["no_evidence", "Sin evidencia de ejecución"],
] as const)("etiqueta el estado %s", async (state, label) => {
  statusMock.mockResolvedValue({
    integrations: [status({ state, mode: "live" })],
  });
  renderWithAuth(<Integrations />);
  expect(await screen.findByText(label)).toBeInTheDocument();
});

test("ofrece reintentar el estado y contempla la lista vacía", async () => {
  const user = userEvent.setup();
  statusMock
    .mockRejectedValueOnce(new Error("sintético"))
    .mockResolvedValue({ integrations: [] });
  renderWithAuth(<Integrations />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No pudimos cargar las integraciones.",
  );
  await user.click(screen.getByRole("button", { name: "Reintentar" }));
  expect(
    await screen.findByText("No hay integraciones para mostrar."),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Actualizar estado" }));
  expect(statusMock).toHaveBeenCalledTimes(3);
});

test("filtra y pagina los eventos", async () => {
  const user = userEvent.setup();
  eventsMock.mockImplementation(async (_token, filters) =>
    page([event], 45, filters?.page),
  );
  renderWithAuth(<IntegrationEvents />);
  expect(await screen.findByText("Página 1 de 3")).toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "Restablecimiento de contraseña" }),
  ).toBeInTheDocument();
  expect(screen.getByText("timeout")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Siguiente" }));
  expect(await screen.findByText("Página 2 de 3")).toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "Ejecuciones registradas" }),
  ).toHaveFocus();
  await user.click(screen.getByRole("button", { name: "Anterior" }));
  await screen.findByText("Página 1 de 3");
  await user.selectOptions(screen.getByLabelText("Servicio"), "resend");
  await user.selectOptions(screen.getByLabelText("Resultado"), "failure");
  await user.click(screen.getByRole("button", { name: "Filtrar eventos" }));
  await screen.findByText("Página 1 de 3");
  expect(eventsMock).toHaveBeenLastCalledWith("synthetic-token", {
    service: "resend",
    outcome: "failure",
    page: 1,
    pageSize: 20,
  });
  await user.click(screen.getByRole("button", { name: "Quitar filtros" }));
  await screen.findByText("Página 1 de 3");
  expect(eventsMock).toHaveBeenLastCalledWith("synthetic-token", {
    page: 1,
    pageSize: 20,
  });
});

test("distingue los vacíos y permite reintentar los eventos", async () => {
  const user = userEvent.setup();
  eventsMock
    .mockRejectedValueOnce(new Error("sintético"))
    .mockResolvedValue(page([]));
  renderWithAuth(<IntegrationEvents />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No pudimos cargar los eventos",
  );
  await user.click(screen.getByRole("button", { name: "Reintentar" }));
  expect(
    await screen.findByText("Todavía no hay ejecuciones registradas."),
  ).toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText("Resultado"), "blocked");
  await user.click(screen.getByRole("button", { name: "Filtrar eventos" }));
  expect(
    await screen.findByText(/coincidan con los filtros/),
  ).toBeInTheDocument();
});

test("el resumen de configuración no presenta valores internos", () => {
  expect(describeService("database", "available").value).toBe("Disponible");
  expect(describeService("email", "configured").value).toBe(
    "Resend (envío real)",
  );
  expect(describeService("aiProvider", "deepseek")).toEqual({
    label: "Proveedor de IA configurado",
    value: "DeepSeek",
  });
  expect(describeService("otro", "x")).toEqual({ label: "otro", value: "x" });
  expect(operationLabel("claim_deadlines")).toBe("Plazos de reclamos");
  expect(operationLabel("nueva_operacion")).toBe("nueva_operacion");
});
