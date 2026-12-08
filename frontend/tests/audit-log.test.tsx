import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthContext } from "../src/auth/useAuth";
import AuditLog from "../src/components/admin/AuditLog";
import {
  listAuditLogs,
  type AuditLogEntry,
  type AuditLogPage,
} from "../src/services/platformService";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));
jest.mock("../src/services/platformService", () => ({
  listAuditLogs: jest.fn(),
}));

const listMock = jest.mocked(listAuditLogs);

const entry: AuditLogEntry = {
  id: "a-1",
  occurredAt: "2026-12-07T03:30:00.000Z",
  actorUserId: "actor-sintetico",
  actorRole: "platform_admin",
  action: "organization.created",
  outcome: "success",
  resourceType: "organization",
  resourceId: "org-sintetica",
  organizationId: "org-contexto",
  correlationId: "corr-1",
  detailCode: "DETALLE",
};
const page = (
  items: AuditLogEntry[],
  extra: Partial<AuditLogPage> = {},
): AuditLogPage => ({
  items,
  page: 1,
  pageSize: 20,
  total: items.length,
  ...extra,
});

function renderLog() {
  const value = {
    authorized: async <T,>(operation: (token: string) => Promise<T>) =>
      operation("synthetic-token"),
  };
  render(
    <AuthContext.Provider value={value as never}>
      <AuditLog />
    </AuthContext.Provider>,
  );
}

beforeEach(() => listMock.mockReset());

test("muestra carga y el detalle de cada evento", async () => {
  listMock.mockResolvedValue(
    page([
      entry,
      {
        ...entry,
        id: "a-2",
        action: "auth.login",
        outcome: "denied",
        actorUserId: null,
        actorRole: null,
        resourceType: null,
        resourceId: null,
        organizationId: null,
        correlationId: null,
        detailCode: null,
      },
    ]),
  );
  renderLog();
  expect(
    screen.getByRole("status", { name: "Cargando auditoría" }),
  ).toBeInTheDocument();
  const first = (
    await screen.findByRole("heading", { name: "Organización creada" })
  ).closest("li")!;
  expect(within(first).getByText("Correcto")).toBeInTheDocument();
  expect(within(first).getByText("actor-sintetico")).toBeInTheDocument();
  expect(within(first).getByText("DETALLE")).toBeInTheDocument();
  const second = screen
    .getByRole("heading", { name: "Inicio de sesión" })
    .closest("li")!;
  expect(within(second).getByText("Denegado")).toBeInTheDocument();
  expect(within(second).getByText("Sin recurso")).toBeInTheDocument();
  expect(listMock).toHaveBeenCalledWith("synthetic-token", {
    page: 1,
    pageSize: 20,
  });
});

test("filtra con fechas ISO, pagina y vuelve a la primera página", async () => {
  const user = userEvent.setup();
  listMock.mockImplementation(async (_token, filters) =>
    page([entry], { page: filters?.page, total: 45 }),
  );
  renderLog();
  expect(await screen.findByText("Página 1 de 3")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Siguiente" }));
  expect(await screen.findByText("Página 2 de 3")).toBeInTheDocument();
  expect(
    screen.getByRole("heading", { name: "Eventos registrados" }),
  ).toHaveFocus();
  await user.click(screen.getByRole("button", { name: "Anterior" }));
  await screen.findByText("Página 1 de 3");
  await user.click(screen.getByRole("button", { name: "Siguiente" }));
  await screen.findByText("Página 2 de 3");

  await user.selectOptions(screen.getByLabelText("Acción"), "auth.login");
  await user.selectOptions(screen.getByLabelText("Resultado"), "failure");
  await user.type(screen.getByLabelText("Identificador del actor"), " u-9 ");
  await user.type(screen.getByLabelText("Desde (Costa Rica)"), "2026-12-01");
  await user.type(screen.getByLabelText("Hasta (Costa Rica)"), "2026-12-02");
  await user.click(screen.getByRole("button", { name: "Aplicar filtros" }));
  expect(await screen.findByText("Página 1 de 3")).toBeInTheDocument();
  expect(listMock).toHaveBeenLastCalledWith("synthetic-token", {
    action: "auth.login",
    outcome: "failure",
    actorId: "u-9",
    from: "2026-12-01T06:00:00.000Z",
    to: "2026-12-03T05:59:59.999Z",
    page: 1,
    pageSize: 20,
  });

  await user.click(screen.getByRole("button", { name: "Limpiar filtros" }));
  await screen.findByText("Página 1 de 3");
  expect(listMock).toHaveBeenLastCalledWith("synthetic-token", {
    page: 1,
    pageSize: 20,
  });
});

test("rechaza un rango invertido y distingue los vacíos", async () => {
  const user = userEvent.setup();
  listMock.mockResolvedValue(page([]));
  renderLog();
  expect(
    await screen.findByText("Todavía no hay eventos de auditoría."),
  ).toBeInTheDocument();
  await user.type(screen.getByLabelText("Desde (Costa Rica)"), "2026-12-05");
  await user.type(screen.getByLabelText("Hasta (Costa Rica)"), "2026-12-01");
  await user.click(screen.getByRole("button", { name: "Aplicar filtros" }));
  expect(screen.getByRole("alert")).toHaveTextContent("no puede ser posterior");
  expect(listMock).toHaveBeenCalledTimes(1);
  await user.click(screen.getByRole("button", { name: "Limpiar filtros" }));
  await user.selectOptions(screen.getByLabelText("Resultado"), "denied");
  await user.click(screen.getByRole("button", { name: "Aplicar filtros" }));
  expect(
    await screen.findByText(/coincidan con los filtros/),
  ).toBeInTheDocument();
});

test("ofrece reintentar tras un error", async () => {
  const user = userEvent.setup();
  listMock
    .mockRejectedValueOnce(new Error("sintético"))
    .mockResolvedValue(page([entry]));
  renderLog();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No pudimos cargar la auditoría.",
  );
  await user.click(screen.getByRole("button", { name: "Reintentar" }));
  expect(
    await screen.findByRole("heading", { name: "Organización creada" }),
  ).toBeInTheDocument();
});
