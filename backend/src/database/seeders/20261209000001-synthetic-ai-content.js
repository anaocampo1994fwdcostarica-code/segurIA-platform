// Contenido SINTÉTICO para desarrollo y demostración: texto de consentimiento de IA (sin validez
// jurídica) y artículos de Knowledge ficticios. Idempotente. Nunca se ejecuta en demo/producción.
const { createHash } = require('node:crypto');

const DOCUMENT_ID = 'c5000000-0000-4000-8000-000000000001';
const VERSION_ID = 'c5000000-0000-4000-8000-000000000101';
const SOURCE_ID = 'c5000000-0000-4000-8000-000000000201';
const CONSENT_TEXT =
  'DOCUMENTO SINTÉTICO DE PRUEBA — SIN VALIDEZ JURÍDICA.\n\nAutoriza a SegurIA a procesar el texto minimizado de documentos de prueba FICTICIOS y sus preguntas con los agentes de IA (modo simulado o, si se configura, el proveedor DeepSeek) para estructurar cláusulas y responder consultas. No cargue datos reales. Puede revocar esta autorización en cualquier momento.';
const ARTICLES = [
  [
    'c5000000-0000-4000-8000-000000000301',
    'Qué es un deducible',
    'article',
    'Contenido sintético de demostración. El deducible es la parte del gasto que asume la persona asegurada antes de que se aplique la cobertura. Su monto y forma de aplicación dependen de cada póliza.',
  ],
  [
    'c5000000-0000-4000-8000-000000000302',
    'Qué es una exclusión',
    'article',
    'Contenido sintético de demostración. Una exclusión describe una situación o gasto que la póliza señala como no cubierto. Revise el texto de su póliza y confirme las dudas con su aseguradora.',
  ],
  [
    'c5000000-0000-4000-8000-000000000303',
    'Cómo ordenar los documentos de un reembolso',
    'guide',
    'Contenido sintético de demostración. Reúna los requisitos que indique su póliza, conserve las facturas originales y anote la fecha de cada atención. La aseguradora decide sobre cada trámite.',
  ],
];

async function apply(sequelize, transaction) {
  const run = (sql, replacements) => sequelize.query(sql, { replacements, transaction });
  await run(
    `INSERT INTO legal_documents (id, document_type, slug, audience, status)
     VALUES (:id, 'ai_processing', 'synthetic-ai-processing', 'ai', 'published') ON CONFLICT DO NOTHING`,
    { id: DOCUMENT_ID },
  );
  await run(
    `INSERT INTO legal_document_versions
       (id, legal_document_id, version, content, content_hash, status, published_at, effective_from)
     VALUES (:id, :document, 'synthetic-1.0', :content, :hash, 'published', '2026-01-01', '2026-01-01')
     ON CONFLICT DO NOTHING`,
    {
      id: VERSION_ID,
      document: DOCUMENT_ID,
      content: CONSENT_TEXT,
      hash: createHash('sha256').update(CONSENT_TEXT, 'utf8').digest('hex'),
    },
  );
  await run(
    `INSERT INTO knowledge_sources (id, name, publisher, verified_at)
     VALUES (:id, 'Glosario sintético de demostración', 'SegurIA (contenido ficticio)', '2026-12-07')
     ON CONFLICT DO NOTHING`,
    { id: SOURCE_ID },
  );
  for (const [id, title, type, content] of ARTICLES) {
    await run(
      `INSERT INTO knowledge_articles
         (id, series_id, title, content, article_type, visibility, source_id, verified_at, status)
       VALUES (:id, :id, :title, :content, :type, 'platform', :source, '2026-12-07', 'published')
       ON CONFLICT DO NOTHING`,
      { id, title, content, type, source: SOURCE_ID },
    );
  }
}

module.exports = {
  ARTICLES,
  VERSION_ID,
  apply,
  up: (queryInterface) =>
    queryInterface.sequelize.transaction((transaction) => apply(queryInterface.sequelize, transaction)),
  // No se borra evidencia de consentimiento ni artículos citados.
  down: async () => {},
};
