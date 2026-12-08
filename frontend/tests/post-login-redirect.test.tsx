// R108: tras iniciar sesión, una ruta pendiente de otro rol lleva al inicio del rol propio.
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AuthProvider } from "../src/auth/AuthContext";
import { postLoginPath } from "../src/auth/postLoginPath";
import RequireAuth from "../src/auth/RequireAuth";
import RequireRole, { RoleHomeRedirect } from "../src/auth/RequireRole";
import { roleHome } from "../src/auth/roleHome";
import PrivateLayout from "../src/components/private/PrivateLayout";
import LoginPage from "../src/pages/auth/LoginPage";
import { ROLE_ROUTES } from "../src/routes/roleRoutes";
import type { UserRole } from "../src/types/auth";
import { build, httpError, session } from "./helpers/auth";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

const ROLES = Object.keys(ROLE_ROUTES) as UserRole[];
const concrete = (path: string) => path.replace(":policyId", "p-1");

describe("postLoginPath", () => {
  it.each(ROLES)("%s: respeta sus rutas y descarta las ajenas", (role) => {
    for (const owner of ROLES)
      for (const path of ROLE_ROUTES[owner].map(concrete))
        expect(postLoginPath(`${path}?x=1`, role)).toBe(
          owner === role ? `${path}?x=1` : roleHome(role),
        );
  });

  it.each([
    "/ADMIN",
    "/Admin/Conocimiento/",
    "/admin?next=/asegurado",
    "/admin#asegurado",
    "/%61dmin",
    "/admin//conocimiento",
    "/asegurado/../admin",
    "/asegurado/%2e%2e/admin",
    "/aseguradora/productos",
  ])("reconoce una ruta ajena escrita como %s", (input) =>
    expect(postLoginPath(input, "insured")).toBe("/asegurado"),
  );

  it.each([
    "/mi-cuenta",
    "/cuenta/eliminar",
    "/inicio",
    "/seguros/medico?x=1",
    "/administrador",
    "/admin-2",
    "/asegurados",
  ])("no confunde %s con una ruta de otro rol", (input) =>
    expect(postLoginPath(input, "insured")).toBe(input),
  );

  it.each([
    undefined,
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "/..//evil.example",
    "/%2e%2e//evil.example",
    "/Iniciar-Sesion",
    "/%72egistro",
  ])("mantiene las defensas ante %s", (input) =>
    expect(postLoginPath(input, "platform_admin")).toBe("/inicio"),
  );

  it("un rol desconocido no entra en ningún portal", () => {
    expect(postLoginPath("/admin", "broker")).toBe("/mi-cuenta");
    expect(postLoginPath("/asegurado", undefined)).toBe("/mi-cuenta");
  });
});

const userAs = (role: UserRole) => ({
  id: "u-1",
  fullName: "Persona Sintética",
  role,
});

function renderApp(
  entry: string | { pathname: string; state?: unknown },
  sessionRole: UserRole | null = null,
) {
  const built = build();
  if (sessionRole)
    built.api.refreshSession.mockImplementation(async () =>
      session({ user: userAs(sessionRole) }),
    );
  else built.api.refreshSession.mockRejectedValue(httpError(401));
  render(
    <AuthProvider coordinator={built.coordinator}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/iniciar-sesion" element={<LoginPage />} />
          <Route element={<RequireAuth />}>
            <Route path="/inicio" element={<RoleHomeRedirect />} />
            <Route element={<PrivateLayout />}>
              {ROLES.map((role) => (
                <Route key={role} element={<RequireRole roles={[role]} />}>
                  {ROLE_ROUTES[role].map((path) => (
                    <Route
                      key={path}
                      path={path}
                      element={<p>Vista {path}</p>}
                    />
                  ))}
                </Route>
              ))}
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
  return built;
}

async function signIn(
  built: ReturnType<typeof build>,
  role: UserRole,
  user = userEvent.setup(),
) {
  built.api.login.mockImplementation(async () =>
    session({ user: userAs(role) }),
  );
  await user.type(
    await screen.findByLabelText("Correo electrónico"),
    "persona@example.test",
  );
  await user.type(screen.getByLabelText("Contraseña"), "clave sintética");
  await user.click(screen.getByRole("button", { name: "Iniciar sesión" }));
}

describe("destino tras iniciar sesión", () => {
  it.each<[UserRole, string]>([
    ["insured", "/admin"],
    ["insurer_manager", "/asegurado/polizas/p-1"],
    ["platform_admin", "/aseguradora"],
  ])("%s con %s pendiente va a su inicio", async (role, from) => {
    const built = renderApp({ pathname: "/iniciar-sesion", state: { from } });
    await signIn(built, role);
    expect(
      await screen.findByText(`Vista ${roleHome(role)}`),
    ).toBeInTheDocument();
    expect(screen.queryByText("Acceso no autorizado")).not.toBeInTheDocument();
  });

  it("respeta una ruta pendiente compatible con parámetros", async () => {
    const built = renderApp("/asegurado/polizas/p-1/analisis");
    await signIn(built, "insured");
    expect(
      await screen.findByText("Vista /asegurado/polizas/:policyId/analisis"),
    ).toBeInTheDocument();
  });

  it("cerrar sesión con un rol y entrar con otro lleva al inicio del nuevo", async () => {
    const user = userEvent.setup();
    const built = renderApp("/admin/conocimiento", "platform_admin");
    await user.click(
      await screen.findByRole("button", { name: "Cerrar sesión" }),
    );
    await signIn(built, "insured", user);
    expect(await screen.findByText("Vista /asegurado")).toBeInTheDocument();
    expect(screen.queryByText("Acceso no autorizado")).not.toBeInTheDocument();
  });
});
