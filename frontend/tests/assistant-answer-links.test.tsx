// Respuestas locales del triage: enlaces internos a las pantallas relacionadas (datos sintéticos).
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AssistantAnswer from "../src/components/intelligence/AssistantAnswer";
import type { ChatReply } from "../src/services/intelligenceService";

const reply = (extra: Partial<ChatReply>): ChatReply =>
  ({
    status: "answered",
    mode: "none",
    route: "general",
    kind: "accident_howto",
    text: "Lo primero es su seguridad. Ante peligro inmediato llame al 911.",
    result: { points: [], notFound: [], needsConfirmation: [] },
    activity: [],
    disclaimer: "",
    ...extra,
  }) as ChatReply;

function show(answer: ChatReply) {
  render(
    <MemoryRouter>
      <AssistantAnswer answer={answer} />
    </MemoryRouter>,
  );
}

test("muestra los enlaces internos del triage y el pie del 911", () => {
  show(
    reply({
      links: [
        { label: "Mis reembolsos", path: "/asegurado/reembolsos" },
        { label: "Asistencias", path: "/asegurado/asistencia" },
        { label: "Red de atención", path: "/asegurado/red-atencion" },
      ],
    }),
  );
  expect(
    screen.getByText(/Ante peligro inmediato llame al 911/),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "Ir a Mis reembolsos" }),
  ).toHaveAttribute("href", "/asegurado/reembolsos");
  expect(
    screen.getByRole("link", { name: "Ir a Asistencias" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("link", { name: "Ir a Red de atención" }),
  ).toBeInTheDocument();
});

test("no enlaza direcciones externas", () => {
  show(
    reply({
      links: [{ label: "Sitio externo", path: "https://ejemplo.test" }],
    }),
  );
  expect(screen.queryByRole("link", { name: /Sitio externo/ })).toBeNull();
});
