import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AuthProvider } from "../src/auth/AuthContext";
import PrivateLayout from "../src/components/private/PrivateLayout";
import ProfilePage from "../src/pages/private/ProfilePage";
import { ROLE_ROUTES } from "../src/routes/roleRoutes";
import { getProfile, updateProfile } from "../src/services/profileService";
import type { UserRole } from "../src/types/auth";
import { build, httpError, makeApi, session, user } from "./helpers/auth";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));
jest.mock("../src/services/profileService", () => ({
  getProfile: jest.fn(),
  updateProfile: jest.fn(),
}));

const getMock = jest.mocked(getProfile);
const updateMock = jest.mocked(updateProfile);

async function renderProfile(role: UserRole, path: string) {
  const api = makeApi();
  api.login.mockImplementation(async () =>
    session({ user: { ...user, role } }),
  );
  const { coordinator } = build({ api });
  await act(async () => {
    await coordinator.login("persona@example.test", "clave-sintetica-larga");
  });
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider coordinator={coordinator}>
        <Routes>
          <Route element={<PrivateLayout />}>
            <Route path={path} element={<ProfilePage />} />
          </Route>
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
  return coordinator;
}

const profile = (role: UserRole, fullName = "Persona Sintética") => ({
  profile: { fullName, email: "persona@example.test", role },
});

beforeEach(() => {
  getMock.mockReset();
  updateMock.mockReset();
});

test.each([
  ["insured", "/asegurado/perfil", "Asegurado"],
  ["insurer_manager", "/aseguradora/perfil", "Administrador de aseguradora"],
  ["platform_admin", "/admin/perfil", "Administrador de SegurIA"],
] as const)(
  "%s tiene su ruta de perfil, con enlace y datos de solo lectura",
  async (role, path, roleText) => {
    getMock.mockResolvedValue(profile(role));
    await renderProfile(role, path);
    expect(ROLE_ROUTES[role]).toContain(path);
    expect(screen.getByRole("link", { name: "Mi perfil" })).toHaveAttribute(
      "href",
      path,
    );
    expect(
      screen.getByRole("status", { name: "Cargando su perfil" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("persona@example.test")).toBeInTheDocument();
    expect(screen.getByText("Rol").nextElementSibling).toHaveTextContent(
      new RegExp(roleText, "i"),
    );
    // Solo el nombre es editable.
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
  },
);

test("al guardar actualiza el nombre de la cabecera sin recargar", async () => {
  const actor = userEvent.setup();
  getMock.mockResolvedValue(profile("insured"));
  updateMock.mockResolvedValue(profile("insured", "Nombre Nuevo"));
  const coordinator = await renderProfile("insured", "/asegurado/perfil");
  const field = await screen.findByLabelText("Nombre completo");
  await actor.clear(field);
  await actor.type(field, "  Nombre Nuevo  ");
  await actor.click(screen.getByRole("button", { name: "Guardar cambios" }));
  expect(
    await screen.findByText("Su nombre fue actualizado."),
  ).toBeInTheDocument();
  expect(updateMock).toHaveBeenCalledWith(expect.any(String), "Nombre Nuevo");
  expect(
    within(screen.getByRole("banner")).getByText("Nombre Nuevo"),
  ).toBeInTheDocument();
  expect(coordinator.getState().user?.fullName).toBe("Nombre Nuevo");
});

test("valida la longitud y explica los errores 400 y 429", async () => {
  const actor = userEvent.setup();
  getMock.mockResolvedValue(profile("insured"));
  updateMock
    .mockRejectedValueOnce(httpError(400, "VALIDATION_ERROR"))
    .mockRejectedValueOnce(httpError(429, "TOO_MANY_REQUESTS", 30));
  await renderProfile("insured", "/asegurado/perfil");
  const field = await screen.findByLabelText("Nombre completo");
  const save = screen.getByRole("button", { name: "Guardar cambios" });
  await actor.clear(field);
  await actor.type(field, "A");
  await actor.click(save);
  expect(screen.getByText(/entre 2 y 150 caracteres/)).toBeInTheDocument();
  expect(field).toHaveAttribute("aria-invalid", "true");
  expect(updateMock).not.toHaveBeenCalled();
  await actor.type(field, "na");
  await actor.click(save);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No pudimos actualizar su nombre.",
  );
  await actor.click(save);
  expect(await screen.findByText(/Demasiadas solicitudes/)).toBeInTheDocument();
});

test("permite reintentar si no se pudo cargar el perfil", async () => {
  const actor = userEvent.setup();
  getMock
    .mockRejectedValueOnce(new Error("sintético"))
    .mockResolvedValue(profile("insured"));
  await renderProfile("insured", "/asegurado/perfil");
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "No pudimos cargar su perfil.",
  );
  await actor.click(screen.getByRole("button", { name: "Reintentar" }));
  expect(await screen.findByLabelText("Nombre completo")).toHaveValue(
    "Persona Sintética",
  );
});

test("sin sesión, actualizar el nombre no crea un usuario", () => {
  const { coordinator } = build();
  coordinator.updateUserName("Nadie");
  expect(coordinator.getState().user).toBeNull();
});
