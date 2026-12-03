import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import InsuranceInformationPage from "../src/pages/public/InsuranceInformationPage";

describe("InsuranceInformationPage", () => {
  it("renderiza información pública de una categoría y navegación", () => {
    render(
      <MemoryRouter initialEntries={["/seguros/medico"]}>
        <Routes>
          <Route path="/seguros/:slug" element={<InsuranceInformationPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(
      screen.getByRole("heading", { name: /seguro médico/i }),
    ).toBeInTheDocument();
    expect(screen.getByText("Deducibles")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Volver al inicio" }),
    ).toHaveAttribute("href", "/");
  });
});
