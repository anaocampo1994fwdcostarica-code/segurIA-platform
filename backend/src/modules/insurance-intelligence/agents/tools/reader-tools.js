// PolicyReader: el modelo decide si hay un análisis previo y qué páginas leer. El texto es el
// ya extraído, minimizado y acotado por el servicio; no hay OCR ni texto inventado.
const { z } = require('zod');
const { defineTool } = require('../tool-registry');
const interactions = require('../../interaction.service');

const PAGE_CHARS = 30_000;

defineTool({
  name: 'consultar_documento',
  label: 'Metadatos del documento consultados',
  description: 'Número de versión, ramo, total de páginas y caracteres extraíbles del documento de la póliza.',
  agents: ['policy_reader'],
  available: (run) => !run.input.segmentNumber,
  input: z.strictObject({}),
  output: z.object({ version: z.number(), ramo: z.string(), paginas: z.number(), caracteres: z.number() }),
  run: (args, run) => ({
    version: run.scope.version.versionNumber,
    ramo: String(run.scope.version.policyType),
    paginas: run.input.pages.length,
    caracteres: run.input.characterCount,
  }),
});

defineTool({
  name: 'recuperar_analisis_anterior',
  label: 'Análisis anterior recuperado',
  description:
    'Resumen del último análisis de ESTA misma versión, si existe. Sirve para saber qué se identificó; las citas se toman siempre de las páginas.',
  agents: ['policy_reader'],
  // Una lectura contractual no pertenece a ninguna versión: no hay análisis anterior que recuperar.
  available: (run) => Boolean(run.scope.version?.versionId) && !run.input.segmentNumber,
  input: z.strictObject({}),
  output: z.object({ existe: z.boolean(), fecha: z.string().optional(), resumen: z.array(z.string()) }),
  async run(args, run) {
    const latest = await interactions.findLatestResult(run.ctx, 'policy_reader', run.scope.version.versionId);
    if (!latest) return { existe: false, resumen: [] };
    return {
      existe: true,
      fecha: new Date(latest.row.createdAt).toISOString(),
      resumen: (latest.result.summary ?? []).slice(0, 8).map((item) => item.statement),
    };
  },
});

defineTool({
  name: 'leer_paginas',
  label: 'Páginas leídas',
  description:
    'Devuelve el texto de un rango de páginas. Si el rango es grande devuelve las primeras y "siguiente" indica desde dónde continuar.',
  agents: ['policy_reader'],
  maxChars: 70_000,
  input: z.strictObject({ desde: z.number().int().min(1), hasta: z.number().int().min(1) }),
  output: z.object({
    paginas: z.array(z.object({ pagina: z.number(), texto: z.string() })),
    siguiente: z.number().nullable(),
  }),
  run({ desde, hasta }, run) {
    const paginas = [];
    let size = 0;
    let siguiente = null;
    for (const page of run.input.pages) {
      if (page.pageNumber < desde || page.pageNumber > hasta) continue;
      if (paginas.length > 0 && size + page.text.length > PAGE_CHARS) {
        siguiente = page.pageNumber;
        break;
      }
      size += page.text.length;
      paginas.push({ pagina: page.pageNumber, texto: page.text });
      run.state.facts.pagesRead = new Set([...(run.state.facts.pagesRead ?? []), page.pageNumber]);
    }
    return { paginas, siguiente };
  },
});
