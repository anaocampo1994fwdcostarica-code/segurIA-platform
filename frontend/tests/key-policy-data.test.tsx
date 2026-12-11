// Cláusulas agrupadas del análisis. Datos sintéticos que viven solo en las pruebas.
import { render, screen, within } from "@testing-library/react";
import KeyPolicyData from "../src/components/intelligence/KeyPolicyData";
import type { Analysis, Clause } from "../src/services/intelligenceService";

jest.mock("../src/services/intelligenceService");
jest.mock("../src/config", () => ({
  API_BASE_URL: "",
  API_TIMEOUT_MS: 10_000,
}));

const clause = (overrides: Partial<Clause> = {}): Clause => ({
  id: "c-1",
  clauseType: "coverage",
  title: "Atención hospitalaria",
  sectionRef: null,
  pageNumber: 2,
  quote: "Cobertura: hospitalización por accidente",
  amount: null,
  currency: null,
  confirmed: true,
  quoteVerified: true,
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
const view = (overrides: Partial<Analysis> = {}) =>
  render(
    <KeyPolicyData
      analysis={analysis(overrides)}
      target={{ policyId: "p-1", versionId: "v-1" }}
    />,
  );
/** Apartado del resumen de montos. */
const group = (name: string) =>
  within(screen.getByRole("heading", { level: 3, name }).parentElement!);
const section = (name: string) => within(screen.getByRole("region", { name }));
const names = (level: number) =>
  screen.queryAllByRole("heading", { level }).map((item) => item.textContent);
const WARNING = /No pudimos verificar esta cita contra el texto/;

it("ordena el resumen de montos y los apartados, con página, sección, cita y monto", () => {
  view({
    clauses: [
      clause({ sectionRef: "Sección 1" }),
      clause({
        id: "c-2",
        clauseType: "deductible",
        title: "Deducible anual",
        quote: "Se aplica un monto fijo por año póliza",
        pageNumber: 4,
        amount: 100000,
        currency: "CRC",
        confirmed: false,
      }),
    ],
  });
  expect(names(2)).toEqual([
    "Resumen claro de montos y límites",
    "Beneficios",
    "Exclusiones",
    "Requisitos y plazos",
  ]);
  expect(
    section("Resumen claro de montos y límites")
      .getAllByRole("heading", { level: 3 })
      .map((item) => item.textContent),
  ).toEqual(["Suma máxima y límites", "Deducible", "Coaseguro", "Copagos"]);
  const benefits = section("Beneficios");
  expect(benefits.getByText(clause().quote)).toBeVisible();
  expect(benefits.getByText("Sección: Sección 1")).toBeInTheDocument();
  expect(benefits.getByText("Cita verificada · página 2")).toBeVisible();
  expect(
    benefits.getByRole("button", { name: /^Verificar en página 2/ }),
  ).toHaveAccessibleName(/^Verificar en página 2 ?: Coberturas, cláusula 1$/);
  const deductible = group("Deducible");
  expect(deductible.getByText(/Monto:.*100.*000/)).toBeInTheDocument();
  expect(
    deductible.getByText("Cita verificada · página 4"),
  ).toBeInTheDocument();
  expect(screen.queryByText(/Sin confirmar|Confirmada/)).toBeNull();
  expect(screen.queryByText(WARNING)).toBeNull();
});

it("advierte solo en las citas que no se verificaron", () => {
  view({
    clauses: [
      clause(),
      clause({
        id: "c-2",
        clauseType: "exclusion",
        title: "Guerra",
        quote: "No se cubren daños por guerra",
        pageNumber: 6,
        quoteVerified: false,
      }),
      // Un campo ausente (servidor anterior) no cuenta como verificada.
      clause({
        id: "c-3",
        clauseType: "requirement",
        title: "Aviso",
        quote: "Debe dar aviso en ocho días",
        pageNumber: 7,
        quoteVerified: undefined,
      }),
    ],
  });
  expect(screen.getAllByText(WARNING)).toHaveLength(2);
  expect(
    section("Exclusiones").getByText(
      "No pudimos verificar esta cita contra el texto · página 6. Compárela con su PDF.",
    ),
  ).toBeVisible();
  expect(section("Beneficios").queryByText(WARNING)).toBeNull();
});

it("muestra cada cláusula una sola vez y no esconde la advertencia de una copia", () => {
  view({
    clauses: [
      clause({ id: "d-1", amount: 5000, currency: "CRC" }),
      clause({
        id: "d-2",
        quote: "  COBERTURA: hospitalización   por accidente ",
        quoteVerified: false,
      }),
    ],
  });
  expect(screen.getAllByText(clause().quote)).toHaveLength(1);
  expect(screen.getAllByRole("button", { name: /Verificar en/ })).toHaveLength(
    1,
  );
  expect(screen.getByText(WARNING)).toBeInTheDocument();
  expect(screen.queryByText(/Cita verificada/)).toBeNull();
  // Una cobertura con monto ya no se repite bajo los límites.
  expect(
    group("Suma máxima y límites").getByText("No encontrado en el documento"),
  ).toBeInTheDocument();
});

it.each([80, 200])(
  "con el título recortado a %i caracteres muestra el texto completo una sola vez",
  (length) => {
    const quote = `8.1 ${"Se excluyen los gastos derivados de actividades de alto riesgo. ".repeat(5)}Fin del texto.`;
    view({
      clauses: [
        clause({
          clauseType: "exclusion",
          title: quote.slice(4, 4 + length),
          quote,
        }),
      ],
    });
    const exclusions = section("Exclusiones");
    expect(exclusions.getAllByText(/Se excluyen los gastos/)).toHaveLength(1);
    expect(exclusions.getByText(/Fin del texto\.$/)).toBeVisible();
    expect(
      exclusions.getByRole("heading", {
        level: 3,
        name: "Exclusiones, cláusula 1, página 2",
      }),
    ).toBeInTheDocument();
  },
);

it.each([
  ["hospitalización", "Cobertura: hospitalización"],
  ["Deducible anual: ₡ 100 000", "Deducible anual ₡ 100 000 por persona"],
])("no repite el título «%s» que la cita ya contiene", (title, quote) => {
  view({ clauses: [clause({ title, quote })] });
  const heading = section("Beneficios").getByRole("heading", { level: 3 });
  expect(heading).toHaveClass("a11y-sr-only");
});

it("conserva, señalando el corte, un título con columnas que la cita no trae", () => {
  const title = "Consulta: Plan A: 10 %; Plan B: 20 %; "
    .repeat(8)
    .slice(0, 200);
  view({
    clauses: [clause({ title, quote: "Consulta 10 % 20 % según el plan" })],
  });
  const benefits = section("Beneficios");
  expect(benefits.getByRole("heading", { level: 3 }).textContent).toBe(
    `${title}…`,
  );
  expect(benefits.getByText("Consulta 10 % 20 % según el plan")).toBeVisible();
});

it("distingue los botones de dos cláusulas de la misma página", () => {
  view({
    clauses: [
      clause(),
      clause({ id: "c-2", title: "Ambulancia", quote: "Traslado terrestre" }),
    ],
  });
  expect(
    screen
      .getAllByRole("button", { name: /^Verificar en página 2/ })
      .map((button) => button.textContent),
  ).toEqual([
    "Verificar en página 2: Coberturas, cláusula 1",
    "Verificar en página 2: Coberturas, cláusula 2",
  ]);
});

it("en revisión las listas largas empiezan abiertas", () => {
  view({
    status: "needs_review",
    clauses: Array.from({ length: 9 }, (_, index) =>
      clause({ id: `c-${index}`, quote: `Cita sintética número ${index}` }),
    ),
  });
  expect(screen.getByText("9 beneficios").closest("details")).toHaveAttribute(
    "open",
  );
});

it("no repite una fila cuyo título solo cambia la puntuación de la cita", () => {
  view({
    clauses: [
      clause({
        clauseType: "deductible",
        title: "Deducible anual: ₡ 100 000",
        quote: "Deducible anual ₡ 100 000",
        amount: 100000,
        currency: "CRC",
      }),
    ],
  });
  const deductible = group("Deducible");
  expect(deductible.getAllByText(/Deducible anual/)).toHaveLength(1);
  expect(deductible.queryByText(/Monto:/)).toBeNull();
});

it("dice que una categoría ausente no está en el documento y aclara el límite", () => {
  view();
  expect(
    section("Exclusiones").getByText("No encontrado en el documento"),
  ).toBeInTheDocument();
  expect(
    group("Suma máxima y límites").getByText(
      /no indica cuánto le queda disponible/,
    ),
  ).toBeInTheDocument();
  expect(screen.queryByText(/simulador/)).not.toBeInTheDocument();
});

it("con lectura parcial no afirma que el dato falte en el documento", () => {
  view({
    processing: {
      totalPages: 5,
      pagesProcessed: 3,
      pagesPending: 2,
      pagesWithoutText: 0,
      coverageStatus: "partial",
      coverageReason: null,
    } as Analysis["processing"],
  });
  expect(
    section("Exclusiones").getByText("No encontrado en las páginas leídas"),
  ).toBeInTheDocument();
  expect(
    screen.queryByText("No encontrado en el documento"),
  ).not.toBeInTheDocument();
});

it("en modo simulado advierte que no encontrar un dato no significa que no exista", () => {
  view({ mode: "simulated" });
  expect(screen.getByRole("status")).toHaveTextContent(
    "Leído sin modelo de IA: puede faltar información que esté redactada de otra forma. Verifíquelo en su póliza.",
  );
});

it("separa el coaseguro del copago y no muestra montos en el coaseguro", () => {
  view({
    clauses: [
      clause({
        id: "c-3",
        clauseType: "copay",
        title: "Participación",
        quote: "COASEGURO del 20 %",
        amount: 900000,
        currency: "CRC",
      }),
      clause({
        id: "c-4",
        clauseType: "copay",
        title: "Atención externa",
        quote: "Copago por consulta",
      }),
    ],
  });
  expect(group("Coaseguro").getByText("Participación")).toBeInTheDocument();
  expect(group("Coaseguro").queryByText(/Monto/)).toBeNull();
  expect(group("Coaseguro").queryByText("Atención externa")).toBeNull();
  expect(group("Copagos").getByText("Atención externa")).toBeInTheDocument();
});

it("una cláusula que nombra coaseguro y copago aparece en un solo apartado", () => {
  view({
    clauses: [
      clause({
        clauseType: "copay",
        title: "Participación",
        quote: "Se aplica coaseguro del 20 % y copago por consulta",
      }),
    ],
  });
  expect(
    group("Coaseguro y copago").getByText("Participación"),
  ).toBeInTheDocument();
  expect(screen.getAllByText("Participación")).toHaveLength(1);
  expect(
    screen.queryByRole("heading", { name: "Coaseguro" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("heading", { name: "Copagos" }),
  ).not.toBeInTheDocument();
});

it("una fila de copago que solo menciona el coaseguro queda bajo Copagos", () => {
  view({
    clauses: [
      clause({
        clauseType: "copay",
        title: "Copago por consulta: ₡ 8 000; fuera de la red: coaseguro",
        quote: "Copago por consulta ₡ 8 000 No aplica (con coaseguro)",
        amount: 8000,
      }),
    ],
  });
  expect(group("Coaseguro").getByText(/No encontrado/)).toBeInTheDocument();
  expect(
    group("Copagos").getByRole("heading", { name: /Copago por consulta:/ }),
  ).toBeInTheDocument();
});

it("pone primero la suma máxima entre los límites", () => {
  view({
    clauses: [
      clause({
        id: "l-1",
        clauseType: "limit",
        title: "Terapia: 10 sesiones",
        quote: "Terapia física hasta 10 sesiones",
      }),
      clause({
        id: "l-2",
        clauseType: "limit",
        title: "Tope general",
        quote: "La suma asegurada es CRC 50000000",
      }),
    ],
  });
  expect(
    group("Suma máxima y límites")
      .getAllByRole("heading", { level: 4 })
      .map((item) => item.textContent),
  ).toEqual(["Tope general", "Terapia: 10 sesiones"]);
});

it("no aparece mientras no hay un resultado", () => {
  const { container } = view({ status: "failed", clauses: [] });
  expect(container).toBeEmptyDOMElement();
});

it("pliega las listas largas, sin esconder las advertencias", () => {
  const many = (
    clauseType: Clause["clauseType"],
    count: number,
    quoteVerified = true,
  ) =>
    Array.from({ length: count }, (_, index) =>
      clause({
        id: `${clauseType}-${index}`,
        clauseType,
        title: `Elemento ${clauseType} ${index}`,
        quote: `Cita sintética ${clauseType} número ${index}`,
        quoteVerified,
      }),
    );
  view({
    clauses: [
      ...many("coverage", 9),
      ...many("exclusion", 13),
      ...many("requirement", 9, false),
    ],
  });
  const details = (text: string) => screen.getByText(text).closest("details");
  expect(details("9 beneficios")).not.toHaveAttribute("open");
  expect(details("13 exclusiones")).toHaveAttribute("open");
  expect(details("9 requisitos y plazos · 9 sin verificar")).toHaveAttribute(
    "open",
  );
});
