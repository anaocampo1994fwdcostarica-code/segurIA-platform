// Recuperación de memoria episódica: solo del titular, del agente y del recurso de la sesión.
const { z } = require('zod');
const { defineTool } = require('../tool-registry');
const memories = require('../memory-policies');
const sources = require('../sources');
const { AGENT_IDS } = require('../ids');

const reference = z.object({ ref: z.string(), tipo: z.string(), texto: z.string() });

defineTool({
  name: 'consultar_memoria',
  label: 'Contexto anterior recuperado',
  description:
    'Recupera lo que se respondió o verificó antes a ESTE titular sobre ESTE recurso (máx. 4). Úsela si la consulta continúa o compara algo previo. Es contexto, no evidencia: cite solo las referencias actuales que devuelve.',
  agents: AGENT_IDS,
  maxChars: 14_000,
  input: z.strictObject({}),
  output: z.object({
    episodios: z.array(
      z.object({
        agente: z.string(),
        fecha: z.string(),
        temas: z.array(z.string()),
        respuestas: z.array(z.string()),
        referencias: z.array(reference),
        datos: z.record(z.string(), z.unknown()).optional(),
      }),
    ),
  }),
  async run(args, run) {
    const episodes = await memories.recall(run.agent.id, run);
    const episodios = [];
    for (const { agent, createdAt, content } of episodes) {
      const live = run.scope.version ? await sources.liveSources(run.ctx, run.scope.version, content) : null;
      // El filtro por póliza sirve para validar el recuerdo; no viaja al proveedor.
      const data = content.data && structuredClone(content.data);
      if (data?.filters) delete data.filters.policyId;
      if (data) run.state.facts.recalled = [...(run.state.facts.recalled ?? []), data];
      episodios.push({
        agente: agent,
        fecha: createdAt.toISOString(),
        temas: content.topics ?? [],
        respuestas: content.statements ?? [],
        referencias: run.state.evidence
          .add(live ?? [])
          .map((item) => ({ ref: item.ref, tipo: item.kind, texto: item.text.slice(0, 400) })),
        ...(data && { datos: data }),
      });
    }
    return { episodios };
  },
});
