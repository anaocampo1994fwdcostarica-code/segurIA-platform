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

it("muestra los apartados en orden, cada dato con su página, cita plegada y monto solo si aporta", () => {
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
    "Requisitos y plazos",
  ]);
  const benefits = group("Beneficios");
  expect(benefits.getByText("Página 2")).toBeInTheDocument();
  expect(benefits.getByText(clause().quote)).not.toBeVisible();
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
    "Leído sin modelo de IA: puede faltar información que esté redactada de otra forma. Verifíquelo en su póliza.",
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

it("no repite el monto que el título ya dice", () => {
  const money = { clauseType: "deductible" as const, currency: "CRC" };
  render(
    <KeyPolicyData
      analysis={analysis({
        clauses: [
          clause({
            ...money,
            id: "m-1",
            title: "Deducible: ₡ 8 000 000",
            amount: 8000000,
          }),
          clause({
            ...money,
            id: "m-2",
            title: "Deducible: CRC 1.500,50",
            amount: 1500.5,
          }),
          // 1000 no es la cifra 100: aquí sí se muestra.
          clause({
            ...money,
            id: "m-3",
            title: "Deducible desde 1000",
            amount: 100,
          }),
        ],
      })}
    />,
  );
  expect(group("Deducible").getAllByText(/Monto:/)).toHaveLength(1);
});

it("lista bajo límites las coberturas con tope, solo con título y página", () => {
  render(
    <KeyPolicyData
      analysis={analysis({
        clauses: [
          clause({ id: "l-1", clauseType: "limit", title: "Máximo anual" }),
          clause({ id: "l-2", title: "Cirugía ambulatoria: Hasta ₡ 8 000" }),
          clause({ id: "l-3", title: "Terapia: 10 sesiones", pageNumber: 7 }),
          clause({ id: "l-4", title: "Ambulancia", amount: 5000 }),
          clause({ id: "l-5", title: "Maternidad" }),
        ],
      })}
    />,
  );
  const limits = group("Límites y disponible");
  expect(
    limits.getByRole("heading", { level: 4, name: "Límites por beneficio" }),
  ).toBeInTheDocument();
  expect(limits.getByText("Máximo anual")).toBeInTheDocument();
  expect(limits.getByText("Terapia: 10 sesiones")).toBeInTheDocument();
  expect(limits.getByText("Página 7")).toBeInTheDocument();
  expect(limits.getByText("Ambulancia")).toBeInTheDocument();
  expect(limits.queryByText("Maternidad")).not.toBeInTheDocument();
  expect(limits.queryByText(/Monto:/)).not.toBeInTheDocument();
  // Solo la cláusula de límite tiene cita en este apartado.
  expect(limits.getAllByText(clause().quote)).toHaveLength(1);
});

it("sin límites ni coberturas con tope dice que no se encontraron", () => {
  render(<KeyPolicyData analysis={analysis()} />);
  const limits = group("Límites y disponible");
  expect(limits.getByText("No encontrado en el documento")).toBeInTheDocument();
  expect(limits.queryByRole("heading", { level: 4 })).not.toBeInTheDocument();
});

it("pliega las listas largas con su conteo, con las exclusiones abiertas", () => {
  const many = (clauseType: Clause["clauseType"], count: number) =>
    Array.from({ length: count }, (_, index) =>
      clause({
        id: `${clauseType}-${index}`,
        clauseType,
        title: `${clauseType} ${index}`,
      }),
    );
  render(
    <KeyPolicyData
      analysis={analysis({
        clauses: [
          ...many("coverage", 9),
          ...many("exclusion", 13),
          ...many("requirement", 8),
          ...many("waiting_period", 1),
        ],
      })}
    />,
  );
  const details = (text: string) => screen.getByText(text).closest("details");
  expect(details("9 beneficios")).not.toHaveAttribute("open");
  expect(details("13 exclusiones")).toHaveAttribute("open");
  expect(details("9 requisitos y plazos")).not.toHaveAttribute("open");
  expect(
    group("Requisitos y plazos").getByText("waiting_period 0"),
  ).toBeInTheDocument();
});

it("no pliega una lista de ocho elementos", () => {
  render(
    <KeyPolicyData
      analysis={analysis({
        clauses: Array.from({ length: 8 }, (_, index) =>
          clause({ id: `e-${index}`, clauseType: "exclusion" }),
        ),
      })}
    />,
  );
  expect(screen.queryByText("8 exclusiones")).not.toBeInTheDocument();
});

it("una fila de copago que solo menciona el coaseguro no se repite bajo Coaseguro", () => {
  render(
    <KeyPolicyData
      analysis={analysis({
        clauses: [
          clause({
            id: "c-9",
            clauseType: "copay",
            title: "Copago por consulta: ₡ 8 000; fuera de la red: coaseguro",
            quote: "Copago por consulta ₡ 8 000 No aplica (con coaseguro)",
            amount: 8000,
          }),
        ],
      })}
    />,
  );
  expect(group("Coaseguro").getByText(/No encontrado/)).toBeInTheDocument();
  expect(
    group("Copago").getByText(/Copago por consulta:/, { selector: "strong" }),
  ).toBeInTheDocument();
});
