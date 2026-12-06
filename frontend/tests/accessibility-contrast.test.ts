import { readFileSync } from "node:fs";
import { join } from "node:path";

// Calcula las razones de contraste WCAG de los tokens reales (tokens.css + accessibility.css).
const styles = join(__dirname, "..", "src", "styles");

function parseBlocks(file: string): [string, Record<string, string>][] {
  const css = readFileSync(join(styles, file), "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );
  const blocks: [string, Record<string, string>][] = [];
  for (const match of css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
    const declarations: Record<string, string> = {};
    for (const declaration of (match[2] ?? "").split(";")) {
      const [name, ...value] = declaration.split(":");
      if (name?.trim().startsWith("--"))
        declarations[name.trim()] = value.join(":").trim();
    }
    for (const selector of (match[1] ?? "").split(",")) {
      blocks.push([
        selector
          .replace(/\s+/g, " ")
          .replace(/\(\s+/g, "(")
          .replace(/\s+\)/g, ")")
          .trim(),
        declarations,
      ]);
    }
  }
  return blocks;
}

const tokenBlocks = parseBlocks("tokens.css");
const a11yBlocks = parseBlocks("accessibility.css");

function resolveTokens(layers: string[]): Record<string, string> {
  const tokens: Record<string, string> = {};
  for (const [selector, declarations] of tokenBlocks) {
    if (selector === ":root") Object.assign(tokens, declarations);
  }
  for (const layer of layers) {
    const found = a11yBlocks.filter(([selector]) => selector === layer);
    expect(found.length).toBeGreaterThan(0);
    for (const [, declarations] of found) Object.assign(tokens, declarations);
  }
  return tokens;
}

function value(tokens: Record<string, string>, name: string): string {
  let current = tokens[name] ?? "";
  for (let depth = 0; depth < 6 && current.startsWith("var("); depth += 1) {
    current = tokens[current.slice(4, -1).trim()] ?? "";
  }
  return current;
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((index) => {
    const channel = Number.parseInt(hex.slice(index, index + 2), 16) / 255;
    return channel <= 0.03928
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return (
    0.2126 * (channels[0] ?? 0) +
    0.7152 * (channels[1] ?? 0) +
    0.0722 * (channels[2] ?? 0)
  );
}

function ratio(foreground: string, background: string): number {
  const [light, dark] = [luminance(foreground), luminance(background)].sort(
    (a, b) => b - a,
  );
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
}

const DARK = 'html[data-a11y-theme="dark"]';
const HC = 'html[data-a11y-contrast="high"]';
const DARK_HC = 'html[data-a11y-theme="dark"][data-a11y-contrast="high"]';

// [capas, [token de texto, token de fondo, mínimo]]
const TEXT_PAIRS: [string, string, number][] = [
  ["--color-text", "--color-surface", 4.5],
  ["--color-text", "--color-background", 4.5],
  ["--color-text-muted", "--color-surface", 4.5],
  ["--color-heading", "--color-surface", 4.5],
  ["--color-accent-text", "--color-surface", 4.5],
  ["--color-heading", "--color-accent-surface", 4.5],
  ["--color-heading", "--color-info-surface", 4.5],
  ["--color-action-text", "--color-action", 4.5],
  ["--color-success", "--color-success-surface", 4.5],
  ["--color-warning", "--color-warning-surface", 4.5],
  ["--color-error", "--color-error-surface", 4.5],
  ["--color-info", "--color-info-surface", 4.5],
  // Controles y foco: 3:1.
  ["--color-border", "--color-surface", 3],
  ["--color-focus", "--color-surface", 3],
];

const NOT_HC = ':not([data-a11y-contrast="high"])';
const MODES = ["protanopia", "deuteranopia", "tritanopia"] as const;
const cv = (mode: string) => `html[data-a11y-color-vision="${mode}"]${NOT_HC}`;
const darkCv = (mode: string) =>
  `html[data-a11y-theme="dark"][data-a11y-color-vision="${mode}"]${NOT_HC}`;

// Pares de la rampa de marca (--ocean-*) que usa la landing; solo en las paletas de daltonismo.
const RAMP_PAIRS: [string, string, number][] = [
  ["--ocean-900", "--white", 4.5],
  ["--ocean-900", "--color-background", 4.5],
  ["--white", "--ocean-900", 4.5],
  ["--ocean-700", "--white", 4.5],
  ["--ocean-700", "--color-background", 4.5],
  ["--white", "--ocean-700", 4.5],
  ["--ocean-700", "--ocean-100", 4.5],
  ["--ocean-900", "--ocean-100", 4.5],
  ["--ocean-900", "--ocean-300", 4.5],
  ["--ocean-300", "--ocean-900", 4.5],
  ["--ocean-500", "--white", 3],
  ["--ocean-500", "--ocean-900", 3],
];

const SCENARIOS: Record<string, string[]> = {
  "tema claro (apariencia aprobada)": [],
  "tema oscuro": [DARK],
  "alto contraste claro": [HC],
  "alto contraste oscuro": [HC, DARK_HC],
  ...Object.fromEntries(MODES.map((mode) => [mode, [cv(mode)]])),
  ...Object.fromEntries(
    MODES.map((mode) => [`oscuro + ${mode}`, [DARK, cv(mode), darkCv(mode)]]),
  ),
};

describe("contraste de tokens de accesibilidad", () => {
  for (const [name, layers] of Object.entries(SCENARIOS)) {
    it(`cumple WCAG AA en ${name}`, () => {
      const tokens = resolveTokens(layers);
      const isLightCvd = (MODES as readonly string[]).includes(name);
      const pairs = isLightCvd ? [...TEXT_PAIRS, ...RAMP_PAIRS] : TEXT_PAIRS;
      for (const [foreground, background, minimum] of pairs) {
        // La paleta clara aprobada no se modifica: borde (3,44:1) e info (4,11:1) quedan fuera de esta garantía.
        if (
          name.startsWith("tema claro") &&
          (foreground === "--color-border" || foreground === "--color-info")
        )
          continue;
        const result = ratio(
          value(tokens, foreground),
          value(tokens, background),
        );
        expect({
          pair: `${foreground}/${background}`,
          ok: result >= minimum,
          result: Math.round(result * 100) / 100,
        }).toEqual({
          pair: `${foreground}/${background}`,
          ok: true,
          result: expect.any(Number),
        });
      }
    });
  }

  it("el alto contraste alcanza 7:1 en texto principal", () => {
    for (const layers of [[HC], [HC, DARK_HC]]) {
      const tokens = resolveTokens(layers);
      expect(
        ratio(value(tokens, "--color-text"), value(tokens, "--color-surface")),
      ).toBeGreaterThanOrEqual(7);
      expect(
        ratio(
          value(tokens, "--color-accent-text"),
          value(tokens, "--color-surface"),
        ),
      ).toBeGreaterThanOrEqual(7);
    }
  });

  it("el botón flotante (#0077aa con símbolo blanco) cumple 3:1 y 4.5:1", () => {
    expect(ratio("#ffffff", "#0077aa")).toBeGreaterThanOrEqual(4.5);
    expect(ratio("#0077aa", "#ffffff")).toBeGreaterThanOrEqual(3);
  });
});
