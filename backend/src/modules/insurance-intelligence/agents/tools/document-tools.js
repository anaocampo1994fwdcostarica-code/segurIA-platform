// DocumentCheck: los faltantes los determina el código; el modelo decide qué consultar y explica.
const { z } = require('zod');
const { defineTool } = require('../tool-registry');
const documents = require('../../../document-management/document.service');
const sources = require('../sources');
const { splitRequirements } = require('../requirements');
const { redact } = require('../../text-safety');

const requirementsOf = (run) =>
  sources.searchClauses(run.ctx, run.scope.version, { types: ['requirement'], limit: 20 });

async function metadataOf(run) {
  const ids = [...new Set((run.input.items ?? []).map((item) => item.documentId).filter(Boolean))];
  const rows = ids.length ? await documents.getOwnDocumentMetadata(run.ctx, ids) : [];
  return new Map(rows.map((row) => [row.id, row]));
}

defineTool({
  name: 'consultar_requisitos',
  label: 'Requisitos de la póliza consultados',
  description: 'Devuelve los requisitos documentales confirmados de la póliza, con referencias C1, C2… para citar.',
  agents: ['document_check'],
  maxChars: 16_000,
  input: z.strictObject({}),
  output: z.object({ requisitos: z.array(z.object({ ref: z.string(), texto: z.string() })) }),
  async run(args, run) {
    const items = run.state.evidence.add(await requirementsOf(run));
    return { requisitos: items.map((item) => ({ ref: item.ref, texto: item.text })) };
  },
});

defineTool({
  name: 'consultar_documentos_asociados',
  label: 'Documentos asociados consultados',
  description:
    'Devuelve categoría y fecha de los documentos que el titular asoció en esta verificación. Nunca su contenido.',
  agents: ['document_check'],
  input: z.strictObject({}),
  output: z.object({ documentos: z.array(z.object({ categoria: z.string(), fecha: z.string() })) }),
  async run(args, run) {
    const rows = [...(await metadataOf(run)).values()];
    return {
      documentos: rows.map((row) => ({ categoria: row.category, fecha: new Date(row.createdAt).toISOString() })),
    };
  },
});

defineTool({
  name: 'verificar_faltantes',
  label: 'Comprobación determinista de requisitos',
  description:
    'Compara los requisitos con lo asociado y devuelve cuáles tienen documento y cuáles faltan. Es la única autoridad sobre faltantes. No valida legalmente ningún documento.',
  agents: ['document_check'],
  input: z.strictObject({}),
  output: z.object({ conDocumento: z.array(z.string()), faltantes: z.array(z.string()) }),
  async run(args, run) {
    const { provided, missing } = splitRequirements(
      await requirementsOf(run),
      run.input.items ?? [],
      await metadataOf(run),
    );
    const titles = (list) => list.map((item) => redact(item.title, run.scope.version));
    return { conDocumento: titles(provided), faltantes: titles(missing) };
  },
});
