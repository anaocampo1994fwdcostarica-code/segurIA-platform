// Orden y agrupación de las cláusulas extraídas. Solo presentación: no calcula ni infiere nada.
import type { Clause } from "../../services/intelligenceService";
import { dehyphenate } from "./quoteRange";

const normalize = (value: string) =>
  value.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();

/** Solo `true` cuenta: un campo ausente o con otro valor se trata como no verificada. */
export const isVerified = (clause: Clause) => clause.quoteVerified === true;

/**
 * Une las cláusulas idénticas (mismo tipo, página y cita). La advertencia nunca se oculta:
 * queda verificada solo si lo están todas las copias.
 */
export function uniqueClauses(clauses: Clause[]): Clause[] {
  const unique = new Map<string, Clause>();
  const conflicting = new Set<string>();
  for (const clause of clauses) {
    const key = [
      clause.clauseType,
      clause.pageNumber,
      normalize(clause.quote),
    ].join("|");
    const first = unique.get(key);
    if (!first) {
      unique.set(key, clause);
      continue;
    }
    // Si las copias traen montos distintos no se elige uno: queda en la cita.
    if (
      first.amount !== null &&
      clause.amount !== null &&
      (first.amount !== clause.amount || first.currency !== clause.currency)
    )
      conflicting.add(key);
    const money = first.amount !== null ? first : clause;
    unique.set(key, {
      ...first,
      // Se conserva el título que aporta algo que la cita no dice.
      title: hasOwnTitle(first) ? first.title : clause.title,
      sectionRef: first.sectionRef ?? clause.sectionRef,
      amount: money.amount,
      currency: money.currency,
      quoteVerified: isVerified(first) && isVerified(clause),
    });
  }
  return [...unique].map(([key, clause]) =>
    conflicting.has(key) ? { ...clause, amount: null, currency: null } : clause,
  );
}

// Sin dos puntos ni espacios: «Concepto: valor» es lo mismo que «Concepto valor».
const loose = (value: string) =>
  normalize(dehyphenate(value)).replace(/[\s:]/g, "");

/** ¿El título dice algo que la cita no? Si la cita ya lo contiene, no se repite. */
export function hasOwnTitle({ title, quote }: Clause): boolean {
  const text = loose(title.replace(/(…|\.{3})$/, ""));
  return text !== "" && !loose(quote).includes(text);
}

/** El servidor corta los títulos a 200 caracteres: el corte se señala. */
export const shownTitle = ({ title }: Clause) =>
  title.length >= 200 && !title.endsWith("…") ? `${title}…` : title;

// Decide el concepto de la fila («Copago por consulta»), no una mención suelta en sus condiciones.
const conceptOf = ({ title, quote }: Clause) => {
  const head = title.split(":")[0] ?? "";
  // Un título largo sin «:» es un recorte de la cita: puede faltarle el otro concepto.
  const cutOff = !title.includes(":") && title.length >= 78;
  return !cutOff && /coaseguro|copago/i.test(head) ? head : `${title} ${quote}`;
};

export type CopayKind = "coinsurance" | "copay" | "both";

/** Cada cláusula de pago compartido cae en un único apartado. */
export function copayKind(clause: Clause): CopayKind {
  const concept = conceptOf(clause);
  if (!/coaseguro/i.test(concept)) return "copay";
  return /copago/i.test(concept) ? "both" : "coinsurance";
}

const MAXIMUM = /suma\s+(m[aá]xima|asegurada)|m[aá]xim[oa]/i;
const namesMaximum = (clause: Clause) =>
  Number(MAXIMUM.test(`${clause.title} ${clause.quote}`));

/** Primero las que nombran la suma máxima o asegurada; el resto conserva su orden. */
export const maximumFirst = <T extends Clause>(clauses: T[]) =>
  [...clauses].sort((a, b) => namesMaximum(b) - namesMaximum(a));
