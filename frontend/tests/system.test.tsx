import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import SystemStatusPage from "../src/pages/public/SystemStatusPage";
import AccessRestrictedPage from "../src/pages/public/AccessRestrictedPage";
import NotFoundPage from "../src/pages/public/NotFoundPage";
import PrivateRoutes from "../src/routes/PrivateRoutes";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

const health = { status: "ok" };

function mockFetch(readiness: unknown, readinessStatus = 200) {
  jest
    .spyOn(global, "fetch")
    .mockResolvedValueOnce(
      new Response(JSON.stringify(health), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    )
    .mockResolvedValueOnce(
      new Response(JSON.stringify(readiness), {
        status: readinessStatus,
        headers: { "content-type": "application/json" },
      }),
    );
}

afterEach(() => jest.restoreAllMocks());

describe("SystemStatusPage", () => {
  it("muestra carga y estado listo", async () => {
    mockFetch({ status: "ready", database: "ok" });
    render(<SystemStatusPage />);
    await waitFor(() =>
      expect(screen.getByText("Sistema disponible")).toBeInTheDocument(),
    );
    expect(
      screen.getByRole("button", { name: "Volver a comprobar" }),
    ).toBeEnabled();
  });

  it("muestra base no disponible y permite reintentar", async () => {
    mockFetch({ status: "not_ready", database: "unavailable" }, 503);
    render(<SystemStatusPage />);
    await waitFor(() =>
      expect(
        screen.getByText("Base de datos no disponible"),
      ).toBeInTheDocument(),
    );
    const user = userEvent.setup();
    (global.fetch as jest.Mock).mockRejectedValueOnce(new TypeError("offline"));
    await user.click(
      screen.getByRole("button", { name: "Volver a comprobar" }),
    );
    await waitFor(() =>
      expect(screen.getByText("Servidor no disponible")).toBeInTheDocument(),
    );
  });

  it("muestra backend no disponible", async () => {
    jest.spyOn(global, "fetch").mockRejectedValue(new TypeError("offline"));
    render(<SystemStatusPage />);
    await waitFor(() =>
      expect(screen.getByText("Servidor no disponible")).toBeInTheDocument(),
    );
  });

  it("muestra error inesperado ante respuestas inválidas", async () => {
    jest.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ status: "bad" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    render(<SystemStatusPage />);
    await waitFor(() =>
      expect(screen.getByText("Error inesperado")).toBeInTheDocument(),
    );
  });
});

describe("páginas y rutas", () => {
  it("renderiza acceso restringido, 404 y rutas privadas", () => {
    render(
      <MemoryRouter>
        <AccessRestrictedPage />
      </MemoryRouter>,
    );
    expect(
      screen.getByRole("link", { name: "Volver al inicio" }),
    ).toHaveAttribute("href", "/");
    render(
      <MemoryRouter>
        <NotFoundPage />
      </MemoryRouter>,
    );
    expect(
      screen.getByRole("heading", { name: "Página no encontrada" }),
    ).toBeInTheDocument();
    render(
      <MemoryRouter>
        <PrivateRoutes roles={["insured"]} />
      </MemoryRouter>,
    );
    expect(
      screen.getAllByRole("heading", { name: "Acceso restringido" }).length,
    ).toBeGreaterThan(0);
  });

  it("navega la ruta no encontrada", () => {
    render(
      <MemoryRouter initialEntries={["/missing"]}>
        <Routes>
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(
      screen.getByRole("heading", { name: "Página no encontrada" }),
    ).toBeInTheDocument();
  });
});
