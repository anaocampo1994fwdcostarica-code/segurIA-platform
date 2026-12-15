import { readFileSync } from "node:fs";
import { join } from "node:path";

// El token de error es --color-error. Un --color-danger no existe: cae al respaldo claro y
// rompe el contraste del aviso de plazo y del recuadro de emergencias en el tema oscuro.
const css = readFileSync(
  join(__dirname, "..", "src", "styles", "private.css"),
  "utf8",
);

describe("tokens de color de private.css", () => {
  it("no usa el token inexistente --color-danger", () => {
    expect(css).not.toMatch(/--color-danger/);
  });
});

describe("diseño responsivo de las páginas privadas", () => {
  it("la rejilla .phase-page no crece con su contenido (sin desborde horizontal en móvil)", () => {
    const block = /\.phase-page\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(block).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  });
});

describe("contraste del selector de PDF", () => {
  it("el icono PDF usa --color-heading (contraste probado sobre --color-info-surface)", () => {
    const picker = readFileSync(
      join(__dirname, "..", "src", "styles", "file-picker.css"),
      "utf8",
    );
    const block = /\.pdf-picker__icon\s*\{([^}]*)\}/.exec(picker)?.[1] ?? "";
    expect(block).toMatch(/color:\s*var\(--color-heading\)/);
  });
});
