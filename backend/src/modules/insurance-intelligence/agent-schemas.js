// Contratos Zod de salida de cada agente. Estrictos: si no cumplen, no se muestra nada.
const { z } = require('zod');
const { CLAUSE_TYPES } = require('../insurance-policies/clause.service');

const text = (max) => z.string().trim().min(1).max(max);
const citation = z.strictObject({ ref: z.string().regex(/^[CK]\d{1,3}$/), quote: z.string().min(12).max(500) });
const point = z.strictObject({ statement: text(700), citations: z.array(citation).min(1).max(4) });
const notes = z.array(text(300)).max(4).default([]);

const answer = z.strictObject({
  outcome: z.enum(['answered', 'insufficient_info']),
  points: z.array(point).max(8),
  notFound: notes,
  needsConfirmation: notes,
});

const OUTPUT_SCHEMAS = Object.freeze({
  policy_reader: z.strictObject({
    // Explicación para el asegurado: cada punto responde una pregunta y señala sus cláusulas.
    summary: z
      .array(
        z.strictObject({
          topic: z.enum(['covers', 'you_pay', 'available', 'how_to_use']).optional(),
          statement: text(400),
          clauseIndexes: z.array(z.number().int().min(0)).min(1),
        }),
      )
      .max(16),
    clauses: z
      .array(
        z.strictObject({
          clauseType: z.enum(CLAUSE_TYPES),
          title: text(200),
          sectionRef: z.string().max(120).nullable(),
          pageNumber: z.number().int().min(1),
          quote: z.string().min(12).max(2000),
          amount: z.number().nonnegative().max(999_999_999_999).nullable(),
          currency: z.enum(['CRC', 'USD']).nullable(),
        }),
      )
      .max(80),
  }),
  coverage_ai: answer,
  exclusion_ai: answer,
  seguro_chat: answer,
  cost_advisor: z.strictObject({
    explanation: z.array(text(500)).min(1).max(5),
    citations: z.array(citation).max(6),
  }),
  document_check: z.strictObject({ notes: z.array(point).max(10) }),
  claim_assistant: answer,
  financial_insights: z.strictObject({
    summary: text(1000),
    observations: z.array(z.strictObject({ statement: text(500), source: z.enum(['currencies', 'monthly']) })).max(8),
  }),
});

module.exports = { OUTPUT_SCHEMAS };
