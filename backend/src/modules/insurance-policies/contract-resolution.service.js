const AppError = require('../../shared/errors/AppError');
const contractDocuments = require('./contract-document.service');

const asDate = (value) => (value ? String(value).slice(0, 10) : null);
const strictlyBefore = (left, right) => left && right && left < right;

/**
 * Resuelve únicamente hechos documentados. El orden de carga y el tipo de documento no crean
 * jerarquía legal. Una sustitución total requiere una relación explícita y alcance declarado.
 */
function resolveDocuments(documents, asOf) {
  const ordered = [...documents].sort((a, b) => a.id.localeCompare(b.id));
  const legacy = ordered.filter((item) => item.legacyVersionId);
  const effectiveEnd = (item) => {
    const next = legacy
      .filter(
        (other) =>
          other.id !== item.id &&
          other.confirmationStatus === 'confirmed' &&
          other.effectiveFrom &&
          item.effectiveFrom &&
          other.effectiveFrom > item.effectiveFrom,
      )
      .map((other) => other.effectiveFrom)
      .sort()[0];
    if (!next) return asDate(item.effectiveTo);
    if (!item.effectiveTo || next <= item.effectiveTo) return next;
    return asDate(item.effectiveTo);
  };
  const applicable = [];
  const future = [];
  const uncertain = [];
  const expired = [];
  for (const item of ordered) {
    const from = asDate(item.effectiveFrom);
    const to = effectiveEnd(item);
    const source = {
      id: item.id,
      documentId: item.documentId,
      documentType: item.documentType,
      legacyVersionId: item.legacyVersionId ?? null,
      effectiveFrom: from,
      effectiveTo: to,
      confirmationStatus: item.confirmationStatus,
      modifiesDocumentId: item.modifiesDocumentId ?? null,
      affectedClauseIds: item.affectedClauseIds ?? [],
    };
    source.affectedBenefitKeys = item.affectedBenefitKeys ?? [];
    if (from && strictlyBefore(asOf, from)) {
      future.push(source);
      continue;
    }
    if (to && (item.legacyVersionId ? asOf >= to : asOf > to)) {
      expired.push(source);
      continue;
    }
    if (!from || !['confirmed', 'superseded'].includes(item.confirmationStatus)) {
      uncertain.push({ ...source, reason: !from ? 'vigencia_no_consta' : 'documento_sin_confirmar' });
      continue;
    }
    applicable.push(source);
  }
  const conflicts = [];
  for (const item of applicable) {
    if (
      ['addendum', 'endorsement', 'renewal'].includes(item.documentType) &&
      (!item.modifiesDocumentId || (item.affectedClauseIds.length === 0 && item.affectedBenefitKeys.length === 0))
    )
      conflicts.push({ documentIds: [item.id], reason: 'alcance_de_modificacion_no_consta' });
    if (item.modifiesDocumentId && !ordered.some((source) => source.id === item.modifiesDocumentId))
      conflicts.push({ documentIds: [item.id], reason: 'documento_modificado_no_disponible' });
  }
  for (let i = 0; i < applicable.length; i += 1) {
    for (let j = i + 1; j < applicable.length; j += 1) {
      const a = applicable[i];
      const b = applicable[j];
      if (a.documentType !== b.documentType || a.documentType === 'unclassified') continue;
      if (a.modifiesDocumentId === b.id || b.modifiesDocumentId === a.id) continue;
      if (a.legacyVersionId || b.legacyVersionId) continue;
      conflicts.push({ documentIds: [a.id, b.id], reason: 'fuentes_del_mismo_tipo_sin_precedencia' });
    }
  }
  return {
    asOf,
    status: conflicts.length
      ? 'conflict'
      : uncertain.length || !applicable.length
        ? 'insufficient_evidence'
        : 'resolved_sources',
    applicable,
    future,
    expired,
    uncertain,
    conflicts,
    coverageDetermination: 'not_determined',
  };
}

async function resolve(ctx, policyId, asOf) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(asOf) ||
    Number.isNaN(Date.parse(`${asOf}T00:00:00Z`)) ||
    new Date(`${asOf}T00:00:00Z`).toISOString().slice(0, 10) !== asOf
  )
    throw new AppError(400, 'INVALID_DATE', 'Indique una fecha válida');
  return resolveDocuments(await contractDocuments.list(ctx, policyId), asOf);
}

module.exports = { resolve, resolveDocuments };
