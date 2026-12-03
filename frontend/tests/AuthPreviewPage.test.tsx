import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AuthPreviewPage from "../src/pages/AuthPreviewPage";

function renderPreview(initialEntry = "/auth-preview") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthPreviewPage />
    </MemoryRouter>,
  );
}

test("muestra el registro visual sin solicitudes de red", () => {
  renderPreview();
  expect(
    screen.getByRole("heading", { name: /cree su cuenta/i }),
  ).toBeInTheDocument();
  expect(screen.queryByText(/documento sintético/i)).not.toBeInTheDocument();
});

test("permite consultar los documentos sintéticos desde el formulario", () => {
  renderPreview();
  fireEvent.click(
    screen.getByRole("button", { name: /términos y condiciones/i }),
  );
  expect(
    screen.getByRole("heading", { name: /documentos legales/i }),
  ).toBeInTheDocument();
  expect(screen.getByText(/sin validez jurídica/i)).toBeInTheDocument();
  fireEvent.click(
    screen.getAllByRole("button", { name: /consultar documento/i })[0],
  );
  expect(
    screen.getByRole("dialog", { name: /términos y condiciones/i }),
  ).toBeInTheDocument();
});

test("mantiene la respuesta de registro genérica en la previsualización", () => {
  renderPreview();
  const checkboxes = screen.getAllByRole("checkbox");
  fireEvent.click(checkboxes[0]);
  fireEvent.click(checkboxes[1]);
  fireEvent.change(screen.getByLabelText("Contraseña"), {
    target: { value: "Una contraseña segura" },
  });
  fireEvent.change(screen.getByLabelText("Confirmar contraseña"), {
    target: { value: "Una contraseña segura" },
  });
  fireEvent.click(screen.getByRole("button", { name: /crear mi cuenta/i }));
  expect(
    screen.getByRole("heading", { name: /revise su correo/i }),
  ).toBeInTheDocument();
});

test("permite inspeccionar verificación y reenvío sin consumir tokens", () => {
  renderPreview("/auth-preview?view=verify");
  fireEvent.click(screen.getByRole("button", { name: /verificar correo/i }));
  expect(
    screen.getByRole("heading", { name: /su cuenta está activa/i }),
  ).toBeInTheDocument();

  renderPreview("/auth-preview?view=resend");
  fireEvent.click(screen.getByRole("button", { name: /solicitar reenvío/i }));
  expect(
    screen.getByRole("heading", { name: /solicitud de reenvío recibida/i }),
  ).toBeInTheDocument();
});

test("muestra los estados visuales restantes sin solicitudes de red", () => {
  renderPreview("/auth-preview?view=register-success");
  expect(
    screen.getByRole("heading", { name: /revise su correo/i }),
  ).toBeInTheDocument();
  expect(screen.getAllByRole("img", { name: "SegurIA" })).toHaveLength(1);
  expect(
    screen.queryByText("Tu guía inteligente en seguros."),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: /reenviar correo de verificación/i }),
  ).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent(
    /recuerde revisar también la carpeta de correo no deseado/i,
  );

  renderPreview("/auth-preview?view=invalid");
  expect(
    screen.getByRole("heading", { name: /enlace no está disponible/i }),
  ).toBeInTheDocument();

  renderPreview("/auth-preview?view=unavailable");
  expect(
    screen.getByRole("heading", { name: /no pudimos cargar/i }),
  ).toBeInTheDocument();
});

test("permite abrir y cerrar cada documento sin marcar decisiones", () => {
  renderPreview("/auth-preview?view=documents");
  expect(screen.getAllByRole("img", { name: "SegurIA" })).toHaveLength(1);
  expect(
    screen.queryByText("Tu guía inteligente en seguros."),
  ).not.toBeInTheDocument();
  fireEvent.click(
    screen.getAllByRole("button", { name: /consultar documento/i })[1],
  );
  expect(
    screen.getByRole("dialog", { name: /aviso de privacidad/i }),
  ).toBeInTheDocument();
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
});
