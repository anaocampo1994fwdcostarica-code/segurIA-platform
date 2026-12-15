import { render, screen } from "@testing-library/react";
import PublicHeader from "../src/components/public/PublicHeader";

describe("cabecera pública", () => {
  it("funciona fuera del proveedor de autenticación y conserva el acceso público", () => {
    render(<PublicHeader />);

    expect(
      screen.getByRole("link", { name: "Inicio de sesión" }),
    ).toHaveAttribute("href", "/iniciar-sesion");
    expect(
      screen.queryByRole("link", { name: "Ir a mi panel" }),
    ).not.toBeInTheDocument();
  });
});
