import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DesignSystemPage from "../src/pages/DesignSystemPage";
import {
  Alert,
  Badge,
  Button,
  Card,
  FormField,
  IconButton,
  Logo,
  Spinner,
} from "../src/components/design-system";

describe("sistema de diseño", () => {
  it("muestra identidad, tokens y componentes del catálogo", () => {
    render(<DesignSystemPage />);
    expect(
      screen.getByRole("heading", { name: "Identidad visual" }),
    ).toBeInTheDocument();
    expect(screen.getAllByAltText("SegurIA")).toHaveLength(2);
    expect(screen.getByText("Paleta Ocean Breeze")).toBeInTheDocument();
    for (const name of ["Cian", "Celeste", "Azul hielo", "Blanco"]) {
      expect(screen.getByText(name).closest("div")).toHaveClass(
        "ds-swatch--light",
      );
    }
    expect(screen.getByText("Solo desarrollo")).toHaveClass("ds-badge");
    expect(screen.getByText("#07075C · --ocean-900")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continuar" })).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "Más opciones" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Correo electrónico")).toBeInTheDocument();
    expect(screen.getAllByRole("status", { name: "Cargando" })).toHaveLength(2);
  });

  it("conserva estados accesibles e interacción de controles", async () => {
    const user = userEvent.setup();
    render(
      <>
        <Button disabled>Deshabilitado</Button>
        <Button loading>Guardando</Button>
        <IconButton label="Cerrar">×</IconButton>
        <FormField label="Nombre" error="Campo obligatorio" />
        <Alert tone="error" title="Error">
          Mensaje
        </Alert>
        <Badge tone="success">Correcto</Badge>
        <Card aria-label="Tarjeta">Contenido</Card>
        <Logo compact />
        <Spinner />
      </>,
    );
    expect(
      screen.getByRole("button", { name: "Deshabilitado" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Cargando Guardando" }),
    ).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("Mensaje");
    expect(screen.getByText("Campo obligatorio")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Tarjeta" })).toBeInTheDocument();
    expect(screen.getByLabelText("Nombre")).toHaveAttribute(
      "aria-describedby",
      `${screen.getByLabelText("Nombre").id}-error`,
    );
    await user.click(screen.getByRole("button", { name: "Cerrar" }));
  });

  it("asocia la ayuda de los campos", () => {
    render(
      <FormField
        label="Correo"
        hint="No comparta credenciales."
        type="email"
      />,
    );
    expect(screen.getByLabelText("Correo")).toHaveAttribute(
      "aria-describedby",
      `${screen.getByLabelText("Correo").id}-hint`,
    );
    expect(screen.getByText("No comparta credenciales.")).toHaveAttribute(
      "id",
      `${screen.getByLabelText("Correo").id}-hint`,
    );
  });
});
