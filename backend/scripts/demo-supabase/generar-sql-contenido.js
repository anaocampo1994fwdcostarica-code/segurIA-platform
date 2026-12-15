// Genera el SQL del contenido SINTÉTICO mínimo de la demostración (documentos legales de prueba,
// consentimiento de IA y Knowledge ficticio). Los seeders rechazan hosts remotos por diseño: este
// SQL se revisa y se ejecuta a mano en el SQL Editor. No se conecta a ninguna base.
// Uso: node scripts/demo-supabase/generar-sql-contenido.js > contenido-demo.sql
const manual = require('../../src/database/seeders-manual/manual-legal-documents');
const aiContent = require('../../src/database/seeders/20261209000001-synthetic-ai-content');

const literal = (value) => {
  if (value === null || value === undefined) return 'NULL';
  if (value instanceof Date) return `'${value.toISOString()}'`;
  return `'${String(value).replaceAll("'", "''")}'`;
};
const bind = (sql, replacements = {}) =>
  sql.replace(/:([a-z]+)\b/g, (match, name) => (name in replacements ? literal(replacements[name]) : match));
const insert = (table, row) =>
  `INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.values(row).map(literal).join(', ')}) ON CONFLICT DO NOTHING`;

/** Sentencias en orden de dependencia. */
async function statements() {
  const out = [];
  for (const document of manual.MANUAL_DOCUMENTS)
    out.push(insert('legal_documents', manual.expectedDocument(document, manual.EFFECTIVE_FROM)));
  for (const document of manual.MANUAL_DOCUMENTS)
    out.push(insert('legal_document_versions', manual.expectedVersion(document, manual.EFFECTIVE_FROM)));
  // Se reutiliza el seeder de IA capturando sus sentencias en lugar de ejecutarlas.
  await aiContent.apply({
    query: async (sql, { replacements }) => out.push(bind(sql.replace(/\s+/g, ' ').trim(), replacements)),
  });
  return out;
}

async function render() {
  const body = (await statements()).map((sql) => `${sql};`).join('\n');
  return `-- Contenido SINTÉTICO de demostración (sin validez jurídica). Revisar antes de ejecutar.\nBEGIN;\nSET LOCAL search_path = seguria;\n${body}\nCOMMIT;\n`;
}

if (require.main === module)
  render()
    .then((sql) => process.stdout.write(sql))
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });

module.exports = { render, statements };
