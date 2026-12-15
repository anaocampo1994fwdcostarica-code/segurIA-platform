// Cláusulas agrupadas del análisis. Datos sintéticos que viven solo en las pruebas.
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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
  row: null,
  ...overrides,
});
const analysis = (overrides: Partial<Analysis> = {}): Analysis => ({
  status: "succeeded",
  attempts: 1,
  attemptsLimit: 3,
  attemptsExhausted: false,
  errorCode: null,
  confirmed: true,
  policyVersion: { id: "v-1", versionNumber: 1 },
  mode: "live",
  readerVersion: "policy-reader.live.v1",
  readerStale: false,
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
    "Datos de la póliza",
    "En palabras sencillas",
    "Suma máxima y disponible",
    "Beneficios",
    "Coaseguro y deducible",
    "Copagos",
    "Exclusiones",
    "Períodos de espera",
    "Requisitos",
  ]);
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
  expect(screen.queryByText(/Cita verificada ·/)).toBeNull();
  // Una cobertura con monto ya no se repite bajo los límites.
  expect(
    group("Suma máxima").getByText("No encontrado en el documento"),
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

it("sin confirmar, las listas largas empiezan abiertas", () => {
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
    group("Disponible").getByText(
      "No consta en el documento: depende de lo ya pagado.",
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
  expect(section("Copagos").getByText("Atención externa")).toBeInTheDocument();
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
    section("Copagos").getByText(/junto con el coaseguro/),
  ).toBeInTheDocument();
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
    section("Copagos").getByRole("heading", { name: /Copago por consulta:/ }),
  ).toBeInTheDocument();
});

it("separa la suma máxima de los demás límites y no calcula lo disponible", () => {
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
  const heading = (name: string) =>
    group(name).getByRole("heading", { level: 4 }).textContent;
  expect(heading("Suma máxima")).toBe("Tope general");
  expect(heading("Otros límites")).toBe("Terapia: 10 sesiones");
  expect(group("Disponible").queryByText(/50000000/)).toBeNull();
});

it("muestra como disponible solo una cifra que el documento escribe", () => {
  view({
    clauses: [
      clause({
        clauseType: "limit",
        title: "Saldo",
        quote: "Monto disponible a la fecha: CRC 40000",
      }),
    ],
  });
  expect(group("Disponible").getByText(/CRC 40000/)).toBeInTheDocument();
});

const row = (
  name: string,
  values: Array<[string | null, string]>,
  overrides: Partial<Clause> = {},
) =>
  clause({
    id: name,
    title: name,
    quote: [name, ...values.map(([, value]) => value)].join(" "),
    row: { name, values: values.map(([label, value]) => ({ label, value })) },
    ...overrides,
  });

it("arma la tabla de beneficios con sus columnas y dice lo no indicado", async () => {
  view({
    clauses: [
      row("Consulta externa", [
        ["Límite", "CRC 100 000"],
        ["Condiciones", "Con orden médica. Aplica copago de CRC 5 000."],
      ]),
      row("Ambulancia", [
        ["Límite", "2 traslados"],
        ["Deducible", "No aplica"],
      ]),
      clause({ id: "extra", quote: "9.1 Chequeo anual preventivo" }),
    ],
  });
  const table = screen.getByRole("table", {
    name: "Beneficios, límites y condiciones según su póliza",
  });
  expect(
    within(table)
      .getAllByRole("columnheader")
      .map((cell) => cell.textContent),
  ).toEqual([
    "Beneficio",
    "Límite",
    "Coaseguro o copago",
    "Deducible",
    "Condiciones",
    "Página",
  ]);
  const cells = (name: string) =>
    within(within(table).getByRole("rowheader", { name }).parentElement!)
      .getAllByRole("cell")
      .map((cell) => cell.textContent?.replace(/\u00a0/g, " "));
  const none = "No indicado para este beneficio";
  // Los montos usan espacio de no separación: se comparan ya normalizados.
  expect(cells("Consulta externa").slice(0, 4)).toEqual([
    "CRC 100 000",
    "Ver Condiciones",
    none,
    "Con orden médica. Aplica copago de CRC 5 000.",
  ]);
  expect(cells("Ambulancia").slice(0, 4)).toEqual([
    "2 traslados",
    none,
    "No aplica",
    none,
  ]);
  expect(cells("Ambulancia")[4]).toContain("Cita verificada · página 2");
  // Sin fila de tabla, el texto completo va aparte, sin celdas vacías.
  expect(
    section("Beneficios").getByRole("heading", {
      name: "Beneficios adicionales",
    }),
  ).toBeInTheDocument();
  expect(screen.getByText("9.1 Chequeo anual preventivo")).toBeVisible();

  await userEvent.click(
    within(table).getByRole("button", { name: /^Ver cita ?: Ambulancia/ }),
  );
  expect(
    within(table).getByRole("button", { name: /^Verificar en página 2/ }),
  ).toBeInTheDocument();
});

it("indica los costos generales de la póliza en las filas sin costo propio", () => {
  view({
    clauses: [
      row("Consultas con especialista", [
        ["Límite", "10 consultas por año"],
        ["Condiciones", "Copago aplicable según el cuadro económico."],
      ]),
      row("Fisioterapia", [
        ["Límite", "20 sesiones por año"],
        ["Condiciones", "Con orden médica."],
      ]),
      clause({
        id: "deductible-general",
        clauseType: "deductible",
        title:
          "Deducible anual por persona: Red Preferente: CRC 150 000; Fuera de la red: CRC 250 000",
        sectionRef: "2. Resumen de condiciones económicas",
        pageNumber: 1,
      }),
      clause({
        id: "coinsurance-general",
        clauseType: "copay",
        title: "Coaseguro: Red Preferente: 10 %; Fuera de la red: 30 %",
        sectionRef: "2. Resumen de condiciones económicas",
        pageNumber: 1,
      }),
      clause({
        id: "copay-specialist",
        clauseType: "copay",
        title:
          "Copago por consulta de especialista: Red Preferente: CRC 15 000; Fuera de la red: No aplica",
        quote: "Copago por consulta de especialista CRC 15 000 No aplica",
        sectionRef: "2. Resumen de condiciones económicas",
        pageNumber: 1,
      }),
    ],
  });
  const table = screen.getByRole("table", {
    name: "Beneficios, límites y condiciones según su póliza",
  });
  const cells = (name: string) =>
    within(within(table).getByRole("rowheader", { name }).parentElement!)
      .getAllByRole("cell")
      .map((cell) => cell.textContent?.replace(/\u00a0/g, " "));
  expect(cells("Consultas con especialista")[1]).toContain(
    "General de la póliza (p. 1): Copago por consulta de especialista",
  );
  expect(cells("Consultas con especialista")[2]).toContain(
    "General de la póliza (p. 1): Deducible anual por persona",
  );
  expect(cells("Fisioterapia")[1]).toContain(
    "General de la póliza (p. 1): Coaseguro",
  );
  expect(cells("Fisioterapia")[2]).toContain(
    "General de la póliza (p. 1): Deducible anual por persona",
  );
});

it("muestra las columnas de red y fuera de red del coaseguro", () => {
  view({
    clauses: [
      row(
        "Coaseguro",
        [
          ["Dentro de la red", "10 %"],
          ["Fuera de la red", "30 %"],
        ],
        { clauseType: "copay" },
      ),
    ],
  });
  const coinsurance = group("Coaseguro");
  expect(coinsurance.getByText("Dentro de la red")).toBeVisible();
  expect(coinsurance.getByText("30 %")).toBeVisible();
  expect(coinsurance.getByText("Cita verificada · página 2")).toBeVisible();
  expect(
    coinsurance.getByRole("button", { name: /^Verificar en página 2/ }),
  ).toBeInTheDocument();
});

it("muestra los datos de la póliza con su página y dice cuáles faltan", () => {
  view({
    mode: "simulated",
    documentData: {
      insurer: { value: "Aseguradora Sintética, S. A.", pageNumber: 1 },
      product: null,
      policyNumber: { value: "••••1234", pageNumber: 1 },
      validity: null,
    },
  });
  const data = section("Datos de la póliza");
  expect(data.getByText("Aseguradora Sintética, S. A.")).toBeVisible();
  expect(data.getByText("••••1234")).toBeVisible();
  expect(data.getAllByText("Página 1")).toHaveLength(2);
  expect(data.getAllByText("No encontrado en el documento")).toHaveLength(2);
  const summary = section("En palabras sencillas");
  expect(
    summary.getByText(
      "En el documento figura: aseguradora Aseguradora Sintética, S. A. (página 1).",
    ),
  ).toBeVisible();
  expect(
    summary.getByText("En la lectura se identificaron: 1 beneficio."),
  ).toBeVisible();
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
  expect(details("9 requisitos · 9 sin verificar")).toHaveAttribute("open");
});

it("remite a Condiciones sin copiar ni recortar frases", () => {
  const conditions = "Deducible y coaseguro 20 %, máx. US$ 500 por evento.";
  view({ clauses: [row("Cirugía", [["Condiciones", conditions]])] });
  const table = screen.getByRole("table");
  expect(within(table).getAllByText("Ver Condiciones")).toHaveLength(2);
  expect(within(table).getAllByText(/máx\./)).toHaveLength(1);
});

it.each([
  "Suma disponible hasta CRC 40000 por evento",
  "Saldo disponible para terapias: CRC 40000",
  "Ambulancia disponible: CRC 40000",
])("no presenta como disponible «%s»", (quote) => {
  view({ clauses: [clause({ clauseType: "limit", title: quote, quote })] });
  expect(group("Disponible").getByText(/No consta/)).toBeInTheDocument();
  expect(
    group("Otros límites").getByText(quote.replace("CRC ", "CRC "), {
      selector: "blockquote",
    }),
  ).toBeInTheDocument();
});

it("no toma como suma máxima un máximo mencionado dentro de un beneficio", () => {
  view({
    clauses: [
      clause({
        id: "l-1",
        clauseType: "limit",
        title: "Terapia: máximo anual 10 sesiones",
        quote: "Terapia máximo anual 10 sesiones",
      }),
      clause({
        id: "l-2",
        clauseType: "limit",
        title: "Máximo anual por persona",
        quote: "Máximo anual por persona CRC 900000",
      }),
    ],
  });
  expect(group("Suma máxima").getByText(/CRC.900000/)).toBeInTheDocument();
  expect(group("Suma máxima").queryByText(/Terapia/)).toBeNull();
  expect(group("Otros límites").getAllByText(/Terapia/)).not.toHaveLength(0);
});

it("si no se pudo leer el PDF no dice que los datos falten en el documento", () => {
  view({ documentData: null });
  const data = section("Datos de la póliza");
  expect(data.getAllByText("No se pudo leer el documento")).toHaveLength(4);
  expect(data.queryByText(/No encontrado/)).toBeNull();
});

it("no parte los montos ni muestra rótulos genéricos de columna", () => {
  view({
    mode: "simulated",
    clauses: [
      row("Suma máxima por persona", [["Detalle", "₡ 40 000 000"]], {
        clauseType: "limit",
        title: "Suma máxima por persona: Detalle: ₡ 40 000 000",
      }),
      row("Consulta", [["Valor", "₡ 8 000"]]),
    ],
  });
  expect(document.body).not.toHaveTextContent(/Detalle:|Valor:/);
  expect(screen.queryByText("Detalle")).toBeNull();
  const sentence = section("En palabras sencillas").getByText(
    /Suma máxima, tal/,
  );
  expect(sentence.textContent).toContain(
    "«Suma máxima por persona: ₡\u00a040\u00a0000\u00a0000»",
  );
  const amount = group("Suma máxima").getByText("₡ 40 000 000", {
    selector: "p",
  });
  expect(amount.textContent).toBe("₡\u00a040\u00a0000\u00a0000");
});
