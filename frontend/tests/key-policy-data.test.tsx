// Datos clave de la póliza. Datos sintéticos que viven solo en las pruebas.
import { render, screen, within } from "@testing-library/react";
import KeyPolicyData from "../src/components/intelligence/KeyPolicyData";
import type { Analysis, Clause } from "../src/services/intelligenceService";

const clause = (overrides: Partial<Clause> = {}): Clause => ({
  id: "c-1",
  clauseType: "coverage",
  title: "Hospitalización",
  sectionRef: null,
  pageNumber: 2,
  quote: "Cobertura: hospitalización por accidente",
  amount: null,
  currency: null,
  confirmed: true,
  ...overrides,
});
const analysis = (overrides: Partial<Analysis> = {}): Analysis => ({
  status: "succeeded",
  attempts: 1,
  errorCode: null,
  confirmed: true,
  policyVersion: { id: "v-1", versionNumber: 1 },
  mode: "live",
  model: null,
  analyzedAt: null,
  summary: [],
  clauses: [clause()],
  processing: {
    totalPages: 5,
    pagesProcessed: 5,
    pagesPending: 0,
    pagesWithoutText: 0,
    coverageStatus: "complete",
    coverageReason: null,
  } as Analysis["processing"],
  ...overrides,
});
const group = (name: string) =>
  within(screen.getByRole("heading", { level: 3, name }).parentElement!);
const headings = () =>
  screen.getAllByRole("heading", { level: 3 }).map((item) => item.textContent);

it("muestra los cinco apartados en orden, cada dato con su página y monto solo si existe", () => {
  render(
    <KeyPolicyData
      analysis={analysis({
        clauses: [
          clause(),
          clause({
            id: "c-2",
            clauseType: "deductible",
            title: "Deducible anual",
            quote: "Deducible: CRC 100000",
            pageNumber: 4,
            amount: 100000,
            currency: "CRC",
            confirmed: false,
          }),
        ],
      })}
    />,
  );
  expect(headings()).toEqual([
    "Beneficios",
    "Coaseguro",
    "Deducible",
    "Límites y disponible",
    "Exclusiones",
  ]);
  const benefits = group("Beneficios");
  expect(benefits.getByText("Página 2")).toBeInTheDocument();
  expect(benefits.getByText(clause().quote)).toBeInTheDocument();
  expect(benefits.queryByText(/Monto/)).not.toBeInTheDocument();
  expect(benefits.queryByText("Sin confirmar")).not.toBeInTheDocument();
  const deductible = group("Deducible");
  expect(deductible.getByText("Página 4")).toBeInTheDocument();
  expect(deductible.getByText(/Monto:.*100.*000/)).toBeInTheDocument();
  expect(deductible.getByText("Sin confirmar")).toBeInTheDocument();
});

it("dice que una categoría ausente no está en el documento y aclara el límite", () => {
  render(<KeyPolicyData analysis={analysis()} />);
  expect(
    group("Exclusiones").getByText("No encontrado en el documento"),
  ).toBeInTheDocument();
  expect(
    group("Límites y disponible").getByText(
      /no indica cuánto le queda disponible/,
    ),
  ).toBeInTheDocument();
  expect(screen.queryByText(/simulador/)).not.toBeInTheDocument();
});

it("con lectura parcial no afirma que el dato falte en el documento", () => {
  render(
    <KeyPolicyData
      analysis={analysis({
        processing: {
          totalPages: 5,
          pagesWithText: 3,
          pagesProcessed: 3,
          pagesPending: 2,
          pagesWithoutText: 0,
          coverageStatus: "partial",
          coverageReason: null,
        } as Analysis["processing"],
      })}
    />,
  );
  expect(
    group("Exclusiones").getByText("No encontrado en las páginas leídas"),
  ).toBeInTheDocument();
  expect(
    screen.queryByText("No encontrado en el documento"),
  ).not.toBeInTheDocument();
});

it("en modo simulado advierte que no encontrar un dato no significa que no exista", () => {
  render(<KeyPolicyData analysis={analysis({ mode: "simulated" })} />);
  expect(screen.getByRole("status")).toHaveTextContent(
    "no significa que su póliza no lo tenga",
  );
});

it("separa el coaseguro del copago sin distinguir mayúsculas", () => {
  render(
    <KeyPolicyData
      analysis={analysis({
        clauses: [
          clause({
            id: "c-3",
            clauseType: "copay",
            title: "Participación",
            quote: "COASEGURO del 20 %",
          }),
          clause({
            id: "c-4",
            clauseType: "copay",
            title: "Consulta",
            quote: "Copago por consulta",
          }),
        ],
      })}
    />,
  );
  expect(headings().slice(1, 3)).toEqual(["Coaseguro", "Copago"]);
  expect(group("Coaseguro").getByText("Participación")).toBeInTheDocument();
  expect(group("Coaseguro").queryByText("Consulta")).not.toBeInTheDocument();
  expect(group("Copago").getByText("Consulta")).toBeInTheDocument();
});

it("no aparece mientras no hay un resultado", () => {
  const { container } = render(
    <KeyPolicyData analysis={analysis({ status: "failed" })} />,
  );
  expect(container).toBeEmptyDOMElement();
});
