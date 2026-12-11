// Resumen «En palabras sencillas». Datos sintéticos que viven solo en las pruebas.
import { render, screen, within } from "@testing-library/react";
import PlainSummary from "../src/components/intelligence/PlainSummary";
import type { Analysis } from "../src/services/intelligenceService";

const analysis = (overrides: Partial<Analysis> = {}): Analysis => ({
  status: "succeeded",
  attempts: 1,
  errorCode: null,
  confirmed: true,
  policyVersion: { id: "v-1", versionNumber: 1 },
  mode: "live",
  model: null,
  analyzedAt: null,
  summary: [
    {
      topic: "you_pay",
      statement: "Usted paga una parte de cada atención.",
      pages: [3],
      sources: [{ pageNumber: 3, quote: "Coaseguro: 10 %" }],
    },
    {
      topic: "covers",
      statement: "Cubre cirugías.",
      pages: [2],
      sources: [{ pageNumber: 2, quote: "Cirugía ambulatoria" }],
    },
  ],
  clauses: [],
  processing: { coverageStatus: "complete" } as Analysis["processing"],
  ...overrides,
});
const question = (name: string) =>
  within(screen.getByRole("heading", { level: 3, name }).parentElement!);
const AVAILABLE = /Lo disponible depende de lo que ya se haya pagado/;

it("ordena los puntos en cuatro preguntas fijas, con página y cita plegada", () => {
  render(<PlainSummary analysis={analysis()} />);
  expect(
    screen.getByRole("heading", { level: 2, name: "En palabras sencillas" }),
  ).toBeInTheDocument();
  expect(
    screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent),
  ).toEqual([
    "¿Qué cubre?",
    "¿Cuánto paga usted?",
    "¿Cuánto queda disponible?",
    "¿Qué debe hacer para usarla?",
  ]);
  const covers = question("¿Qué cubre?");
  expect(covers.getByText("Cubre cirugías.")).toBeInTheDocument();
  expect(covers.getByText("Página 2")).toBeInTheDocument();
  expect(covers.getByText("Cirugía ambulatoria")).not.toBeVisible();
  expect(
    question("¿Cuánto queda disponible?").getByText(AVAILABLE),
  ).toBeInTheDocument();
  expect(
    question("¿Qué debe hacer para usarla?").getByText(
      "No encontrado en el documento",
    ),
  ).toBeInTheDocument();
  expect(
    screen.getByText("Texto redactado con IA: revíselo contra las citas."),
  ).toBeInTheDocument();
});

it("con lectura parcial y sin modelo lo dice", () => {
  render(
    <PlainSummary
      analysis={analysis({ mode: "simulated", processing: null })}
    />,
  );
  expect(
    question("¿Cuánto queda disponible?").getByText(
      "No encontrado en las páginas leídas",
    ),
  ).toBeInTheDocument();
  expect(
    screen.getByText(
      "Sin modelo de IA: se muestran los datos tal como aparecen en el documento.",
    ),
  ).toBeInTheDocument();
  expect(screen.queryByText(/redactado con IA/)).not.toBeInTheDocument();
});

it("conserva la lista «Resumen» en análisis antiguos sin tema", () => {
  render(
    <PlainSummary
      analysis={analysis({
        summary: [{ statement: "Incluye hospitalización.", pages: [2, 4] }],
      })}
    />,
  );
  expect(
    screen.getByRole("heading", { level: 2, name: "Resumen" }),
  ).toBeInTheDocument();
  expect(screen.getByText("(páginas: 2, 4)")).toBeInTheDocument();
  expect(screen.queryByRole("heading", { level: 3 })).not.toBeInTheDocument();
});

it("no muestra nada sin resumen", () => {
  const { container } = render(
    <PlainSummary analysis={analysis({ summary: [] })} />,
  );
  expect(container).toBeEmptyDOMElement();
});

it("sin modelo no repite como resumen lo que ya dicen las cláusulas", () => {
  const clauses: Analysis["clauses"] = [
    {
      id: "c-1",
      clauseType: "coverage",
      title: "Cirugía ambulatoria",
      sectionRef: null,
      pageNumber: 2,
      quote: "Cobertura de cirugía ambulatoria",
      amount: null,
      currency: null,
      confirmed: false,
      quoteVerified: true,
    },
  ];
  const summary: Analysis["summary"] = [
    { topic: "covers", statement: "Cirugía ambulatoria", pages: [2] },
  ];
  const { container, rerender } = render(
    <PlainSummary
      analysis={analysis({ mode: "simulated", clauses, summary })}
    />,
  );
  expect(container).toBeEmptyDOMElement();
  // Con el modelo real la explicación se conserva.
  rerender(
    <PlainSummary analysis={analysis({ mode: "live", clauses, summary })} />,
  );
  expect(
    screen.getByRole("heading", { name: "En palabras sencillas" }),
  ).toBeInTheDocument();
});
