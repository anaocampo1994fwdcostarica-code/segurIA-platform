// Reparte las columnas de una fila de tabla del PDF entre las de la tabla de beneficios.
// Solo copia texto literal: no calcula, no infiere ni completa lo ausente.
import type { Clause, ClauseRow } from "../../services/intelligenceService";
import { isGenericLabel } from "./clauseGroups";

export const NOT_INDICATED = "No indicado para este beneficio";
export const SEE_CONDITIONS = "Ver Condiciones";

const plain = (value: string) =>
  value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const CONDITIONS = /condicion|observacion|detalle|descripcion|nota|requisito/;
const DEDUCTIBLE = /deducible/;
const SHARE = /coaseguro|copago/;
const LIMIT = /limite|tope|suma|maxim|monto/;

/** Fila utilizable: todas sus columnas tienen encabezado; si no, no se sabe qué es cada valor. */
export const tableRow = (clause: Clause): ClauseRow | null =>
  clause.row?.values.length && clause.row.values.every(({ label }) => label)
    ? clause.row
    : null;

export interface BenefitCells {
  limit: string[];
  share: string[];
  deductible: string[];
  conditions: string[];
}

export interface GeneralPolicyTerms {
  deductible: Clause | null;
  coinsurance: Clause | null;
  copays: Clause[];
}

type Column = { label: string; value: string };

// Con una sola columna del mismo concepto basta el valor; con varias se rotula cada una.
const lines = (columns: Column[]) =>
  columns.map(({ label, value }) =>
    columns.length > 1 ? `${label}: ${value}` : value,
  );

const generalLine = (clause: Clause | null) =>
  clause
    ? `General de la póliza (p. ${clause.pageNumber}): ${clause.title}`
    : null;

function benefitCopay(name: string, copays: Clause[]): Clause | null {
  const benefit = plain(name);
  const category = /emergencia|urgencia/.test(benefit)
    ? /emergencia/
    : /especialista/.test(benefit)
      ? /especialista/
      : /consulta|medicina general/.test(benefit)
        ? /medicina general/
        : null;
  return category
    ? (copays.find((clause) => category.test(plain(clause.title))) ?? null)
    : null;
}

export function benefitCells(
  { name, values }: ClauseRow,
  general: GeneralPolicyTerms = {
    deductible: null,
    coinsurance: null,
    copays: [],
  },
): BenefitCells {
  const conditions: Column[] = [];
  const limit: Column[] = [];
  const share: Column[] = [];
  const deductible: Column[] = [];
  const others: string[] = [];
  for (const { label: raw, value } of values) {
    const column = { label: raw ?? "", value };
    const label = plain(column.label);
    // Un rótulo genérico no dice qué es el valor: se muestra tal cual, sin rótulo.
    if (isGenericLabel(raw)) others.push(value);
    else if (CONDITIONS.test(label)) conditions.push(column);
    else if (DEDUCTIBLE.test(label) || SHARE.test(label)) {
      if (DEDUCTIBLE.test(label)) deductible.push(column);
      if (SHARE.test(label)) share.push(column);
    } else if (LIMIT.test(label)) limit.push(column);
    // Columnas de otro tipo (planes, redes): se conservan rotuladas junto a las condiciones.
    else others.push(`${column.label}: ${value}`);
  }
  const text = [...lines(conditions), ...others];
  // Sin columna propia no se copian frases sueltas (perderían contexto): se remite al texto.
  const referred = (concept: RegExp) =>
    text.some((line) => concept.test(plain(line))) ? [SEE_CONDITIONS] : [];
  const unnamedLimit = others.length ? [SEE_CONDITIONS] : [];
  const hasOwnShare = text.some((line) => SHARE.test(plain(line)));
  const hasOwnDeductible = text.some((line) => DEDUCTIBLE.test(plain(line)));
  const selectedCopay = benefitCopay(name, general.copays);
  const shareFallback = selectedCopay ?? general.coinsurance;
  const fallbackShare = () => {
    if (
      hasOwnShare &&
      selectedCopay &&
      text.some((line) => /copago/i.test(plain(line)))
    )
      return [generalLine(selectedCopay)!];
    if (hasOwnShare) return referred(SHARE);
    const policyShare = generalLine(shareFallback);
    return policyShare ? [policyShare] : referred(SHARE);
  };
  const deductibleLine = generalLine(general.deductible);
  const deductibleText = hasOwnDeductible
    ? referred(DEDUCTIBLE)
    : deductibleLine
      ? [deductibleLine]
      : referred(DEDUCTIBLE);
  return {
    limit: limit.length ? lines(limit) : unnamedLimit,
    share: share.length ? lines(share) : fallbackShare(),
    deductible: deductible.length ? lines(deductible) : deductibleText,
    conditions: text,
  };
}
