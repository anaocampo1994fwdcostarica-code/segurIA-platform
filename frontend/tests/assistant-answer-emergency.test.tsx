import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AssistantAnswer from "../src/components/intelligence/AssistantAnswer";
import type { ChatReply } from "../src/services/intelligenceService";

jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

const reply: ChatReply = {
  status: "answered",
  mode: "none",
  route: "general",
  kind: "assistance",
  text: "Si hay heridos o peligro inmediato, llame al 911 ahora.\n\nAnte peligro inmediato llame al 911.",
  emergency: { number: "911", urgent: true },
  links: [
    { label: "Mis reembolsos", path: "/asegurado/reembolsos" },
    { label: "Red de atención", path: "/asegurado/red-atencion" },
    { label: "Externo", path: "//evil.example" },
  ],
  result: { points: [], notFound: [], needsConfirmation: [] },
  activity: [],
  disclaimer: "",
};

describe("AssistantAnswer en emergencias", () => {
  it("destaca el 911 y enlaza solo rutas internas", () => {
    render(
      <MemoryRouter>
        <AssistantAnswer answer={reply} />
      </MemoryRouter>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("llame al 911");
    expect(
      screen.getByRole("link", { name: "Mis reembolsos" }),
    ).toHaveAttribute("href", "/asegurado/reembolsos");
    expect(
      screen.getByRole("link", { name: "Red de atención" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Externo" })).toBeNull();
    expect(
      screen.getByText("Respuesta local de SegurIA, sin consultar IA"),
    ).toBeInTheDocument();
  });
});
