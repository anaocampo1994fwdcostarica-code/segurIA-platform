import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import HomePage from "../src/pages/public/HomePage";

describe("HomePage", () => {
  it("presenta la propuesta pública y las cinco categorías oficiales", () => {
    render(<HomePage />);
    expect(
      screen.getByRole("heading", { name: "Tu guía inteligente en seguros." }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Inteligencia que genera confianza"),
    ).toBeInTheDocument();
    for (const category of [
      "Seguro médico",
      "Seguro automóvil",
      "Seguro vida",
      "Seguro viaje",
      "Seguro hogar",
    ]) {
      expect(
        screen.getByRole("heading", { name: category }),
      ).toBeInTheDocument();
    }
    expect(
      screen.getByRole("link", { name: "Estado técnico" }),
    ).toHaveAttribute("href", "/system-status");
    expect(screen.getAllByText("Información clara")).toHaveLength(1);
    expect(screen.getAllByText("Orientación responsable")).toHaveLength(1);
    expect(screen.getByText("Organice")).toBeInTheDocument();
    expect(screen.getByText("Sus seguros y referencias.")).toBeInTheDocument();
    expect(
      screen.getByText("Orientación responsable").previousElementSibling,
    ).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByText(/únicamente datos sintéticos/)).toBeInTheDocument();
  });

  it("gestiona el menú móvil con estado accesible", async () => {
    const user = userEvent.setup();
    render(<HomePage />);
    const menu = screen.getByRole("button", { name: "Abrir menú" });
    expect(menu).toHaveAttribute("aria-expanded", "false");
    await user.click(menu);
    expect(screen.getByRole("button", { name: "Cerrar menú" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await user.click(screen.getByRole("link", { name: "Confianza" }));
    expect(screen.getByRole("button", { name: "Abrir menú" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("cierra el menú móvil mediante Escape", async () => {
    const user = userEvent.setup();
    render(<HomePage />);
    await user.click(screen.getByRole("button", { name: "Abrir menú" }));
    await user.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "Abrir menú" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.getByRole("button", { name: "Abrir menú" })).toHaveFocus();
  });

  it("permite controlar categorías y preguntas frecuentes", async () => {
    const user = userEvent.setup();
    render(<HomePage />);
    await user.click(screen.getByRole("button", { name: "Imagen siguiente" }));
    await user.click(
      screen.getByRole("button", { name: "Reproducir carrusel" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Categoría siguiente" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Reproducir categorías" }),
    );
    const faq = screen.getByRole("button", {
      name: "¿SegurIA es una compañía aseguradora?",
    });
    await user.click(faq);
    expect(faq).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getByText(/No\. SegurIA no comercializa seguros/),
    ).toBeVisible();
  });
});
