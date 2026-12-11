// Ubica una cita dentro del texto de una página con la misma normalización del backend
// (Unicode, guiones de corte de línea, espacios y mayúsculas) para poder resaltarla.
// Igual que el backend: el guion de fin de línea solo se quita cuando une una palabra.
const LINE_BREAK = String.raw`(?<=\p{L})-[ \t]*\n[ \t]*(?=\p{Ll})`;
const BROKEN_WORD = new RegExp(LINE_BREAK, "uy");
const BRACKETS: Record<string, string> = { "‹": "<", "›": ">" };

export const dehyphenate = (value: string) =>
  value.replace(new RegExp(LINE_BREAK, "gu"), "");

function normalizeWithMap(value: string) {
  let text = "";
  const starts: number[] = [];
  const ends: number[] = [];
  const clusters = value.matchAll(/\P{M}\p{M}*|\p{M}+/gu);
  let skipUntil = 0;
  for (const match of clusters) {
    const start = match.index ?? 0;
    if (start < skipUntil) continue;
    const cluster = match[0];
    if (cluster === "-") {
      BROKEN_WORD.lastIndex = start;
      const broken = BROKEN_WORD.exec(value);
      if (broken) {
        skipUntil = start + broken[0].length;
        continue;
      }
    }
    for (const char of cluster.normalize("NFKC").toLowerCase()) {
      const isSpace = /\s/.test(char);
      if (isSpace && (text === "" || text.endsWith(" "))) continue;
      const unit = isSpace ? " " : (BRACKETS[char] ?? char);
      text += unit;
      for (let i = 0; i < unit.length; i += 1) {
        starts.push(start);
        ends.push(start + cluster.length);
      }
    }
  }
  return { text, starts, ends };
}

/** Posiciones [inicio, fin) en el texto original, o `null` si la cita no aparece. */
export function findQuoteRange(
  source: string,
  quote: string,
): [number, number] | null {
  const page = normalizeWithMap(source);
  const wanted = normalizeWithMap(quote).text.trim();
  if (!wanted) return null;
  const index = page.text.indexOf(wanted);
  if (index < 0) return null;
  const start = page.starts[index];
  const end = page.ends[index + wanted.length - 1];
  return start === undefined || end === undefined ? null : [start, end];
}
