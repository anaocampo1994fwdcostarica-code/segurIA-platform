import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ApiError } from "../src/services/api";
import EmailVerificationPage from "../src/pages/public/EmailVerificationPage";
import { resendVerification, verifyEmail } from "../src/services/authService";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

jest.mock("../src/services/authService", () => ({
  resendVerification: jest.fn(),
  verifyEmail: jest.fn(),
}));

const mockedVerify = jest.mocked(verifyEmail);
const mockedResend = jest.mocked(resendVerification);
const token = "A".repeat(43);

function renderPage(entry = "/verificar-correo") {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <EmailVerificationPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  window.history.replaceState(null, "", "/verificar-correo");
  mockedVerify.mockResolvedValue({ message: "verified" });
  mockedResend.mockResolvedValue({ message: "accepted" });
});

test("limpia el fragmento y solo verifica después de la acción explícita", async () => {
  window.history.replaceState(null, "", `/verificar-correo#token=${token}`);
  renderPage();
  expect(window.location.hash).toBe("");
  expect(mockedVerify).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /verificar correo/i }));
  await waitFor(() => expect(mockedVerify).toHaveBeenCalledWith(token));
  expect(
    await screen.findByRole("heading", { name: /su cuenta está activa/i }),
  ).toBeInTheDocument();
});

test("maneja token inválido y permite reenvío genérico con validación de correo", async () => {
  renderPage();
  expect(
    screen.getByRole("heading", { name: /enlace no está disponible/i }),
  ).toBeInTheDocument();
  fireEvent.click(
    screen.getByRole("button", { name: /solicitar un nuevo enlace/i }),
  );
  fireEvent.click(screen.getByRole("button", { name: /solicitar reenvío/i }));
  expect(screen.getByText(/correo electrónico válido/i)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Correo electrónico"), {
    target: { value: "persona@example.test" },
  });
  fireEvent.click(screen.getByRole("button", { name: /solicitar reenvío/i }));
  await waitFor(() =>
    expect(mockedResend).toHaveBeenCalledWith("persona@example.test"),
  );
  expect(
    await screen.findByRole("heading", {
      name: /solicitud de reenvío recibida/i,
    }),
  ).toBeInTheDocument();
});

test("maneja el rechazo del token sin exponer detalles internos", async () => {
  window.history.replaceState(null, "", `/verificar-correo#token=${token}`);
  mockedVerify.mockRejectedValue(
    new ApiError("http", "internal", { status: 400 }),
  );
  renderPage();
  fireEvent.click(screen.getByRole("button", { name: /verificar correo/i }));
  expect(
    await screen.findByRole("heading", {
      name: /enlace no está disponible/i,
    }),
  ).toBeInTheDocument();
  expect(screen.queryByText(/internal/i)).not.toBeInTheDocument();
});

test("mantiene la respuesta genérica ante límite de reenvío", async () => {
  mockedResend.mockRejectedValue(new ApiError("http", "rate", { status: 429 }));
  renderPage("/verificar-correo?resend=1");
  fireEvent.change(screen.getByLabelText("Correo electrónico"), {
    target: { value: "persona@example.test" },
  });
  fireEvent.click(screen.getByRole("button", { name: /solicitar reenvío/i }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    /demasiados intentos/i,
  );
});

test("muestra carga, impide doble envío y permite reintentar tras un fallo de red", async () => {
  window.history.replaceState(null, "", `/verificar-correo#token=${token}`);
  let rejectFirst: (reason: unknown) => void = () => undefined;
  mockedVerify.mockImplementationOnce(
    () =>
      new Promise((_, reject) => {
        rejectFirst = reject;
      }),
  );
  renderPage();
  fireEvent.click(screen.getByRole("button", { name: /verificar correo/i }));
  const busy = screen.getByRole("button", { name: /verificando/i });
  expect(busy).toBeDisabled();
  fireEvent.click(busy);
  expect(mockedVerify).toHaveBeenCalledTimes(1);

  rejectFirst(new ApiError("network", "offline"));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    /no pudimos conectar/i,
  );
  const retry = screen.getByRole("button", { name: /verificar correo/i });
  expect(retry).toBeEnabled();
  fireEvent.click(retry);
  await waitFor(() => expect(mockedVerify).toHaveBeenLastCalledWith(token));
  expect(
    await screen.findByRole("heading", { name: /su cuenta está activa/i }),
  ).toBeInTheDocument();
  expect(window.location.hash).toBe("");
});

test("la cuenta activada permite iniciar sesión de verdad", async () => {
  window.history.replaceState(null, "", `/verificar-correo#token=${token}`);
  render(
    <MemoryRouter initialEntries={["/verificar-correo"]}>
      <Routes>
        <Route path="/verificar-correo" element={<EmailVerificationPage />} />
        <Route
          path="/iniciar-sesion"
          element={<p>Pantalla de inicio de sesión</p>}
        />
      </Routes>
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole("button", { name: /verificar correo/i }));
  await screen.findByRole("heading", { name: /su cuenta está activa/i });
  fireEvent.click(screen.getByRole("button", { name: /iniciar sesión/i }));
  expect(
    await screen.findByText("Pantalla de inicio de sesión"),
  ).toBeInTheDocument();
});
