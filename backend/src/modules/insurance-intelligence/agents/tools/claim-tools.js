// Consulta del seguimiento propio asociado a la sesión. Solo lectura; no cambia estados.
const { z } = require('zod');
const { defineTool } = require('../tool-registry');
const claims = require('../../../claims-tracking/claims.service');
const { redact } = require('../../text-safety');

defineTool({
  name: 'consultar_reclamacion',
  label: 'Reclamación propia consultada',
  description:
    'Devuelve el estado actual y los requisitos del seguimiento de reclamación del titular para esta póliza. No es evidencia contractual y no se puede citar.',
  agents: ['seguro_chat', 'claim_assistant'],
  available: (run) => Boolean(run.scope.claimId),
  input: z.strictObject({}),
  output: z.object({
    tipo: z.string(),
    ramo: z.string(),
    estado: z.string(),
    requisitos: z.array(z.object({ titulo: z.string(), cumplido: z.boolean() })),
  }),
  async run(args, run) {
    const claim = await claims.get(run.ctx, run.scope.claimId);
    return {
      tipo: claim.claimType,
      ramo: claim.policyType,
      estado: claim.status,
      requisitos: claim.requirements.slice(0, 20).map(({ title, fulfilled }) => ({
        titulo: redact(title, run.scope.version),
        cumplido: Boolean(fulfilled),
      })),
    };
  },
});
