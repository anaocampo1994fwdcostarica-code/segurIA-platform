// Ubica una cita dentro del texto de una página con la misma normalización del backend
// (Unicode, guiones de corte de línea, espacios y mayúsculas) para poder resaltarla.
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
      const broken = /^-\s*\n\s*/.exec(value.slice(start));
      if (broken) {
        skipUntil = start + broken[0].length;
        continue;
      }
    }
    for (const char of cluster.normalize("NFKC").toLowerCase()) {
      const isSpace = /\s/.test(char);
      if (isSpace && (text === "" || text.endsWith(" "))) continue;
      const unit = isSpace ? " " : char;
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
