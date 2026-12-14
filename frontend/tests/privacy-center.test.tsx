// Tarea 1.7: Centro de Privacidad con sesión simulada y servicio simulado (datos sintéticos).
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AuthProvider } from "../src/auth/AuthContext";
import RequireAuth from "../src/auth/RequireAuth";
import RequireRole from "../src/auth/RequireRole";
import PrivateLayout from "../src/components/private/PrivateLayout";
import PrivacyCenterPage from "../src/pages/private/PrivacyCenterPage";
import * as privacy from "../src/services/privacyService";
import * as ai from "../src/services/intelligenceService";
import type { UserRole } from "../src/types/auth";
import { build, httpError, session } from "./helpers/auth";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));
jest.mock("../src/services/privacyService");
jest.mock("../src/services/intelligenceService");
const api = privacy as jest.Mocked<typeof privacy>;

const data = (
  overrides: Partial<privacy.PersonalData> = {},
): privacy.PersonalData => ({
  account: {
    id: "u-1",
    fullName: "Persona Sintética",
    email: "persona@example.test",
    role: "insured",
    status: "active",
    emailVerifiedAt: "2026-12-01T10:00:00.000Z",
    createdAt: "2026-12-01T10:00:00.000Z",
  },
  consents: {
    current: [
      {
        id: "c-1",
        purpose: "terms_and_conditions",
        decision: "granted",
        recordedAt: "2026-12-01T10:00:00.000Z",
        documentType: "terms_and_conditions",
        documentVersion: "synthetic-1.0",
      },
    ],
    history: [],
  },
  privacyRequests: [],
  ...overrides,
});

function renderAs(role: UserRole) {
  const built = build();
  built.api.refreshSession.mockImplementation(async () =>
    session({ user: { id: "u-1", fullName: "Persona Sintética", role } }),
  );
  render(
    <AuthProvider coordinator={built.coordinator}>
      <MemoryRouter initialEntries={["/asegurado/privacidad"]}>
        <Routes>
          <Route path="/iniciar-sesion" element={<p>Pantalla de acceso</p>} />
          <Route path="/acceso-restringido" element={<p>Restringido</p>} />
          <Route element={<RequireAuth />}>
            <Route element={<PrivateLayout />}>
              <Route element={<RequireRole roles={["insured"]} />}>
                <Route
                  path="/asegurado/privacidad"
                  element={<PrivacyCenterPage />}
                />
              </Route>
              <Route path="*" element={<p>Otra pantalla</p>} />
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );
}

beforeEach(() => {
  jest.resetAllMocks();
  api.getMyData.mockResolvedValue(data());
  jest.mocked(ai.getAiConsent).mockResolvedValue({
    available: true,
    granted: true,
    document: { version: "1.0", content: "Texto sintético." },
    decidedAt: "2026-12-01T12:00:00.000Z",
  });
  jest.mocked(ai.listInteractions).mockResolvedValue({ interactions: [] });
  jest.mocked(ai.listMemories).mockResolvedValue({ memories: [] });
});

describe("Centro de Privacidad", () => {
  it("muestra los datos propios y el enlace de navegación del asegurado", async () => {
    renderAs("insured");
    expect(
      await screen.findByRole("heading", { name: "Centro de Privacidad" }),
    ).toBeInTheDocument();
    expect(screen.getByText("persona@example.test")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Privacidad" })).toHaveAttribute(
      "href",
      "/asegurado/privacidad",
    );
    expect(
      screen.getByText("No ha registrado solicitudes."),
    ).toBeInTheDocument();
    expect(api.getMyData).toHaveBeenCalledWith("access-1");
  });

  it("incluye la sección de inteligencia artificial con historial y memoria comprensibles", async () => {
    jest.mocked(ai.listInteractions).mockResolvedValue({
      interactions: [
        {
          id: "i-1",
          agent: "coverage_ai",
          status: "answered",
          mode: "simulated",
          model: null,
          promptVersion: "v1",
          createdAt: "2026-12-01T12:00:00.000Z",
        },
      ],
    });
    renderAs("insured");
    expect(
      await screen.findByRole("heading", { name: "Historial de uso de IA" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("Análisis de coberturas"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/CoverageAI/)).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Lo que SegurIA recuerda" }),
    ).toBeInTheDocument();
  });

  it("indica el modo de cada registro y solo el modelo real menciona DeepSeek", async () => {
    const record = {
      agent: "coverage_ai",
      status: "answered" as const,
      model: null,
      promptVersion: "v1",
      createdAt: "2026-12-01T12:00:00.000Z",
    };
    jest.mocked(ai.listInteractions).mockResolvedValue({
      interactions: [
        ...(["none", "simulated", "live"] as const).map((mode) => ({
          ...record,
          id: mode,
          mode,
        })),
        {
          ...record,
          id: "failed",
          mode: "live" as const,
          status: "provider_error" as const,
        },
      ],
    });
    renderAs("insured");
    const list = await screen.findByRole("list", {
      name: "Historial de uso de IA",
    });
    const rows = within(list).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("Sin modelo (determinista)");
    expect(rows[0]).not.toHaveTextContent("DeepSeek");
    expect(rows[1]).toHaveTextContent("Simulado");
    expect(rows[1]).not.toHaveTextContent("DeepSeek");
    expect(rows[2]).toHaveTextContent("Modelo (DeepSeek)");
    expect(rows[3]).toHaveTextContent("No se completó");
    expect(rows[3]).not.toHaveTextContent("DeepSeek");
  });

  it("no se muestra a otros roles ni consulta el backend", async () => {
    renderAs("platform_admin");
    await waitFor(() =>
      expect(screen.queryByText("Cargando sesión")).not.toBeInTheDocument(),
    );
    expect(
      screen.queryByRole("heading", { name: "Centro de Privacidad" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Privacidad" }),
    ).not.toBeInTheDocument();
    expect(api.getMyData).not.toHaveBeenCalled();
  });

  it("rectifica el nombre, otorga consentimiento y registra una solicitud sin enviar identificadores", async () => {
    api.rectifyName.mockResolvedValue({ account: data().account });
    api.setSpecificConsent.mockResolvedValue({
      consent: data().consents.current[0],
    });
    api.createPrivacyRequest.mockResolvedValue({
      request: {
        id: "r-1",
        requestType: "access",
        status: "received",
        createdAt: "",
        updatedAt: "",
        resolvedAt: null,
      },
    });
    const user = userEvent.setup();
    renderAs("insured");
    const name = await screen.findByLabelText("Nombre completo");
    await user.clear(name);
    await user.type(name, "  Nombre Corregido ");
    await user.click(
      screen.getByRole("button", { name: "Guardar corrección" }),
    );
    await waitFor(() =>
      expect(api.rectifyName).toHaveBeenCalledWith(
        expect.any(String),
        "Nombre Corregido",
      ),
    );
    expect(
      await screen.findByText("Su nombre fue actualizado."),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Otorgar consentimiento específico" }),
    );
    await waitFor(() =>
      expect(api.setSpecificConsent).toHaveBeenCalledWith(
        expect.any(String),
        "granted",
      ),
    );

    await user.selectOptions(
      screen.getByLabelText("Tipo de solicitud"),
      "export",
    );
    await user.click(
      screen.getByRole("button", { name: "Registrar solicitud" }),
    );
    await waitFor(() =>
      expect(api.createPrivacyRequest).toHaveBeenCalledWith(
        expect.any(String),
        "export",
      ),
    );
  });

  it("lleva la eliminación a su página sin registrar una solicitud", async () => {
    const user = userEvent.setup();
    renderAs("insured");
    await user.selectOptions(
      await screen.findByLabelText("Tipo de solicitud"),
      "deletion",
    );
    expect(
      screen.queryByRole("button", { name: "Registrar solicitud" }),
    ).not.toBeInTheDocument();
    const link = screen.getByRole("link", {
      name: "Continuar a eliminar mi cuenta",
    });
    expect(link).toHaveAttribute("href", "/cuenta/eliminar");
    await user.click(link);
    expect(screen.getByText("Otra pantalla")).toBeInTheDocument();
    expect(api.createPrivacyRequest).not.toHaveBeenCalled();
  });

  it("permite revocar y cancelar solicitudes recibidas; informa errores del servidor", async () => {
    api.getMyData.mockResolvedValue(
      data({
        consents: {
          current: [
            {
              id: "c-2",
              purpose: "specific_consent",
              decision: "granted",
              recordedAt: "2026-12-02T10:00:00.000Z",
              documentType: null,
              documentVersion: null,
            },
          ],
          history: [],
        },
        privacyRequests: [
          {
            id: "r-9",
            requestType: "export",
            status: "received",
            createdAt: "2026-12-02T10:00:00.000Z",
            updatedAt: "2026-12-02T10:00:00.000Z",
            resolvedAt: null,
          },
        ],
      }),
    );
    api.setSpecificConsent.mockRejectedValue(
      httpError(409, "CONSENT_UNAVAILABLE"),
    );
    api.cancelPrivacyRequest.mockResolvedValue({
      request: {
        id: "r-9",
        requestType: "export",
        status: "cancelled",
        createdAt: "",
        updatedAt: "",
        resolvedAt: null,
      },
    });
    const user = userEvent.setup();
    renderAs("insured");
    await user.click(
      await screen.findByRole("button", {
        name: "Revocar consentimiento específico",
      }),
    );
    await waitFor(() =>
      expect(api.setSpecificConsent).toHaveBeenCalledWith(
        expect.any(String),
        "revoked",
      ),
    );
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    await waitFor(() =>
      expect(api.cancelPrivacyRequest).toHaveBeenCalledWith(
        expect.any(String),
        "r-9",
      ),
    );
  });

  it("exporta en JSON y muestra un error de carga con reintento", async () => {
    const createObjectURL = jest.fn(() => "blob:sintetico");
    const revokeObjectURL = jest.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const click = jest
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
    api.exportMyData.mockResolvedValue({
      ...data(),
      format: "seguria.personal-data.v1",
      generatedAt: "",
    });
    api.getMyData
      .mockRejectedValueOnce(httpError(503))
      .mockResolvedValue(data());
    const user = userEvent.setup();
    renderAs("insured");
    await user.click(await screen.findByRole("button", { name: "Reintentar" }));
    await user.click(
      await screen.findByRole("button", { name: "Exportar mis datos (JSON)" }),
    );
    expect(
      await screen.findByText("Exportación generada."),
    ).toBeInTheDocument();
    expect(click).toHaveBeenCalled();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:sintetico");
  });
});

describe("etiquetas de consentimiento", () => {
  it("no muestra los valores internos", async () => {
    const base = data().consents.current[0]!;
    api.getMyData.mockResolvedValue(
      data({
        consents: {
          current: [
            {
              ...base,
              id: "c-ai",
              purpose: "ai_processing",
              decision: "revoked",
            },
          ],
          history: [],
        },
      }),
    );
    renderAs("insured");
    expect(
      await screen.findByText("Procesamiento con inteligencia artificial"),
    ).toBeInTheDocument();
    expect(screen.queryByText("ai_processing")).not.toBeInTheDocument();
  });
});
