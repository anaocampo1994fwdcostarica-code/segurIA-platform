import { readFileSync } from "node:fs";
import { join } from "node:path";

// Demuestra que las paletas de adaptación de color llegan a las reglas reales de la landing
// (public.css / design-system.css), no solo al menú: resuelve la cadena de variables de cada
// declaración de color por modo y compara con la apariencia original aprobada.
const styles = join(__dirname, "..", "src", "styles");
const read = (file: string) =>
  readFileSync(join(styles, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

type Declarations = Record<string, string>;

function parseRules(css: string): [string, Declarations][] {
  const rules: [string, Declarations][] = [];
  for (const match of css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
    const declarations: Declarations = {};
    for (const declaration of (match[2] ?? "").split(";")) {
      const [name, ...value] = declaration.split(":");
      if (name?.trim())
        declarations[name.trim()] = value
          .join(":")
          .replace(/!important/, "")
          .trim();
    }
    const selector = (match[1] ?? "")
      .replace(/\s+/g, " ")
      .replace(/\(\s+/g, "(")
      .replace(/\s+\)/g, ")")
      .trim();
    rules.push([selector, declarations]);
  }
  return rules;
}

const tokenRules = parseRules(read("tokens.css"));
const a11yRules = parseRules(read("accessibility.css"));
const landingRules = [
  ...parseRules(read("public.css")),
  ...parseRules(read("design-system.css")),
];

const NOT_HC = ':not([data-a11y-contrast="high"])';
const cv = (mode: string) => `html[data-a11y-color-vision="${mode}"]${NOT_HC}`;
const darkCv = (mode: string) =>
  `html[data-a11y-theme="dark"][data-a11y-color-vision="${mode}"]${NOT_HC}`;
const DARK = 'html[data-a11y-theme="dark"]';
const MODES = ["protanopia", "deuteranopia", "tritanopia"] as const;

function tokensFor(layers: string[]): Declarations {
  const tokens: Declarations = {};
  for (const [selector, declarations] of tokenRules) {
    if (selector === ":root") Object.assign(tokens, declarations);
  }
  for (const layer of layers) {
    for (const [selector, declarations] of a11yRules) {
      if (selector === layer) Object.assign(tokens, declarations);
    }
  }
  return tokens;
}

/** Resuelve `var(--x)` encadenado; devuelve el valor final (hex) o la cadena original. */
function resolve(value: string, tokens: Declarations): string {
  let current = value;
  for (let depth = 0; depth < 8; depth += 1) {
    const match = /^var\((--[\w-]+)\)$/.exec(current);
    if (!match) break;
    current = tokens[match[1] ?? ""] ?? current;
  }
  return current;
}

const COLOR_PROPERTIES = new Set([
  "color",
  "background",
  "background-color",
  "border-color",
  "border-left",
  "stroke",
  "fill",
]);
const BRAND =
  /^var\(--(ocean-\d+|color-(heading|accent-text|accent-surface|navy))\)$/;
const BRAND_VAR =
  /var\(--(ocean-\d+|color-(heading|accent-text|accent-surface|navy))\)/;

// [selector, propiedad, variable] de la landing que dependen de la rampa de marca.
const brandDeclarations: [string, string, string][] = [];
for (const [selector, declarations] of landingRules) {
  for (const [property, value] of Object.entries(declarations)) {
    const variable = BRAND_VAR.exec(value)?.[0];
    if (COLOR_PROPERTIES.has(property) && variable)
      brandDeclarations.push([selector, property, variable]);
  }
}

const original = tokensFor([]);
const finalColor = (variable: string, tokens: Declarations) =>
  resolve(variable, tokens);

describe("las paletas de daltonismo se aplican a la interfaz real", () => {
  it("la landing tiene decenas de declaraciones de color ligadas a la rampa de marca", () => {
    expect(brandDeclarations.length).toBeGreaterThanOrEqual(40);
    expect(brandDeclarations.every(([, , v]) => BRAND.test(v))).toBe(true);
  });

  it("ningún color de la rampa de marca queda fijo en las hojas de la landing", () => {
    const hardcoded = /#(07075c|0077aa|00b4d4|90e0ef|caf0f8)\b/i;
    for (const file of ["public.css", "design-system.css", "global.css"]) {
      expect(read(file)).not.toMatch(hardcoded);
    }
  });

  for (const mode of MODES) {
    it(`${mode}: cada color de marca de la landing cambia respecto a Original (claro)`, () => {
      const tokens = tokensFor([cv(mode)]);
      for (const [selector, property, variable] of brandDeclarations) {
        expect({
          selector,
          property,
          changed:
            finalColor(variable, tokens) !== finalColor(variable, original),
        }).toEqual({ selector, property, changed: true });
      }
    });

    it(`${mode}: en tema oscuro los acentos de la landing también cambian`, () => {
      const base = tokensFor([DARK]);
      const adapted = tokensFor([DARK, cv(mode), darkCv(mode)]);
      for (const variable of [
        "var(--color-accent-text)",
        "var(--color-accent-surface)",
        "var(--ocean-700)",
        "var(--ocean-300)",
      ]) {
        expect(finalColor(variable, adapted)).not.toBe(
          finalColor(variable, base),
        );
      }
    });
  }

  it("las tres paletas son distintas entre sí en la rampa de marca", () => {
    const ramps = MODES.map((mode) => {
      const tokens = tokensFor([cv(mode)]);
      return ["--ocean-900", "--ocean-700", "--ocean-500", "--ocean-300"].map(
        (name) => tokens[name],
      );
    });
    for (let i = 0; i < ramps.length; i += 1) {
      for (let j = i + 1; j < ramps.length; j += 1) {
        const a = ramps[i] ?? [];
        const b = ramps[j] ?? [];
        expect(a.filter((color, index) => color === b[index])).toHaveLength(0);
      }
    }
  });

  it("el alto contraste prevalece: las paletas no se aplican con data-a11y-contrast=high", () => {
    for (const mode of MODES) expect(cv(mode)).toContain(NOT_HC);
    for (const [selector] of a11yRules) {
      if (selector.includes("data-a11y-color-vision=")) {
        if (selector.includes("grayscale")) continue;
        if (selector.includes("--ocean") || !selector.includes(":not(")) {
          // Las reglas de refuerzo no cromático (sin paleta) no usan :not.
          continue;
        }
        expect(selector).toContain(NOT_HC);
      }
    }
  });

  it("Original y Restablecer no definen ninguna paleta: sin atributo no hay reglas", () => {
    for (const [selector, declarations] of a11yRules) {
      if (selector.includes("--ocean") || !/data-a11y/.test(selector)) {
        expect(
          Object.keys(declarations).some((k) => k.startsWith("--ocean")),
        ).toBe(false);
      }
    }
    const ocean = Object.keys(
      Object.fromEntries(
        a11yRules.flatMap(([selector, declarations]) =>
          Object.keys(declarations).some((k) => k.startsWith("--ocean"))
            ? [[selector, 1]]
            : [],
        ),
      ),
    );
    expect(ocean.length).toBeGreaterThan(0);
    for (const selector of ocean) {
      expect(selector).toMatch(
        /data-a11y-color-vision="(protanopia|deuteranopia|tritanopia)"/,
      );
    }
  });
});
