import { render, screen } from "@testing-library/react";
import BusinessPromotion from "../src/components/public/BusinessPromotion";
import BusinessSolutionsPage from "../src/pages/public/BusinessSolutionsPage";

describe("propuesta empresarial pública", () => {
  it("presenta la tarjeta comercial y su enlace informativo", () => {
    render(<BusinessPromotion />);
    expect(
      screen.getByRole("heading", {
        name: /Lleve la inteligencia de SegurIA/i,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Más información" }),
    ).toHaveAttribute("href", "/soluciones-empresariales");
  });

  it("presenta las soluciones y el contacto comercial", () => {
    render(<BusinessSolutionsPage />);
    expect(screen.getByText("SegurIA Business")).toBeInTheDocument();
    expect(
      screen.getByText("Soluciones para aseguradoras"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Contactar" })).toHaveAttribute(
      "href",
      "tel:+50684229991",
    );
    expect(
      screen.getByRole("link", { name: /Volver a SegurIA/ }),
    ).toHaveAttribute("href", "/");
  });
});
