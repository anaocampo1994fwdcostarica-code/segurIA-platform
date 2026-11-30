import { render, screen } from "@testing-library/react";
import { BrowserRouter } from "react-router-dom";
import AccessRestrictedPage from "../src/pages/public/AccessRestrictedPage";

describe("páginas públicas", () => {
  it("renderiza la página pública de estado del sistema", () => {
    render(
      <BrowserRouter>
        <AccessRestrictedPage />
      </BrowserRouter>,
    );
    expect(screen.getByRole("heading")).toBeInTheDocument();
  });
});
