import { render, screen } from "@testing-library/react";
import BusinessPromotion from "../src/components/public/BusinessPromotion";
import BusinessSolutionsPage from "../src/pages/public/BusinessSolutionsPage";
import { getPublicCatalog } from "../src/services/catalogService";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));
jest.mock("../src/services/catalogService");

beforeEach(() => {
  jest.mocked(getPublicCatalog).mockResolvedValue({
    items: [
      {
        code: "telefono-comercial",
        label: "Teléfono",
        value: "+506 8422-9991",
        source: null,
      },
    ],
  });
});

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

  it("presenta las soluciones y el contacto comercial", async () => {
    render(<BusinessSolutionsPage />);
    expect(screen.getByText("SegurIA Business")).toBeInTheDocument();
    expect(
      screen.getByText("Soluciones para aseguradoras"),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("link", { name: "Contactar" }),
    ).toHaveAttribute("href", "tel:+50684229991");
    expect(
      screen.getByRole("link", { name: /Volver a SegurIA/ }),
    ).toHaveAttribute("href", "/");
  });
});
