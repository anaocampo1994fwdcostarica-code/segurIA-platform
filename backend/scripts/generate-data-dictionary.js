// Genera docs/arquitectura/22-modelo-de-datos.md (DER y diccionario) a partir del catálogo REAL de
// PostgreSQL tras las migraciones. Solo lee estructura, nunca filas; usa únicamente seguria_test.
// Uso (desde backend/): npm run db:test:migrate && node scripts/generate-data-dictionary.js
// Las pruebas (tests/integration/data-dictionary.test.js) fallan si el documento queda desfasado.
const fs = require('node:fs');
const path = require('node:path');
const { loadEnvFilesStrict } = require('../src/config/env-files');
const { IDENTITY_SQL, checkTestIdentity } = require('../src/config/environment-guard');
const { TABLES, GROUPS } = require('./data-dictionary-annotations');

const OUTPUT = path.resolve(__dirname, '../../docs/arquitectura/22-modelo-de-datos.md');

const QUERIES = {
  columns: `SELECT c.relname AS "table", a.attname AS "column", format_type(a.atttypid, a.atttypmod) AS type,
       NOT a.attnotnull AS nullable, pg_get_expr(d.adbin, d.adrelid) AS "default"
     FROM pg_attribute a
     JOIN pg_class c ON c.oid = a.attrelid AND c.relkind = 'r'
     JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
     LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
    WHERE a.attnum > 0 AND NOT a.attisdropped
    ORDER BY c.relname, a.attnum`,
  constraints: `SELECT c.relname AS "table", k.conname AS name, k.contype AS type, f.relname AS target,
       pg_get_constraintdef(k.oid) AS definition,
       ARRAY(SELECT a.attname::text FROM unnest(k.conkey) WITH ORDINALITY u(num, ord)
              JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = u.num ORDER BY u.ord) AS columns
     FROM pg_constraint k
     JOIN pg_class c ON c.oid = k.conrelid
     JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
     LEFT JOIN pg_class f ON f.oid = k.confrelid
    WHERE k.contype IN ('p','f','u','c')
    ORDER BY c.relname, k.contype, k.conname`,
  indexes: `SELECT tablename AS "table", indexname AS name, indexdef AS definition
     FROM pg_indexes WHERE schemaname = 'public' ORDER BY tablename, indexname`,
  triggers: `SELECT c.relname AS "table", t.tgname AS name, p.proname AS function
     FROM pg_trigger t
     JOIN pg_class c ON c.oid = t.tgrelid
     JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
     JOIN pg_proc p ON p.oid = t.tgfoid
    WHERE NOT t.tgisinternal ORDER BY c.relname, t.tgname`,
};

const cell = (value) =>
  String(value ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\s*\n\s*/g, ' ');
const row = (...values) => `| ${values.map(cell).join(' | ')} |`;
const mermaidType = (type) =>
  type
    .replace(/\(.*\)/, '')
    .replace(/ /g, '_')
    .replace(/\[\]/, '_array');

function diagram(names, catalog) {
  const lines = ['```mermaid', 'erDiagram'];
  for (const table of names) {
    for (const fk of catalog.constraints.filter((k) => k.table === table && k.type === 'f')) {
      const optional = catalog.columns.some((c) => c.table === table && fk.columns.includes(c.column) && c.nullable);
      // Si la FK contiene una clave única de la tabla, hay como máximo una fila por destino.
      const single = catalog.constraints.some(
        (k) => k.table === table && ['p', 'u'].includes(k.type) && k.columns.every((c) => fk.columns.includes(c)),
      );
      lines.push(
        `  ${fk.target} ${optional ? '|o' : '||'}--${single ? 'o|' : 'o{'} ${table} : "${fk.columns.join(', ')}"`,
      );
    }
  }
  for (const table of names) {
    const keys = catalog.constraints.filter((k) => k.table === table);
    const has = (type, column) => keys.some((k) => k.type === type && k.columns.includes(column));
    lines.push(`  ${table} {`);
    for (const column of catalog.columns.filter((c) => c.table === table)) {
      const marks = [has('p', column.column) && 'PK', has('f', column.column) && 'FK'].filter(Boolean).join(', ');
      lines.push(`    ${mermaidType(column.type)} ${column.column}${marks ? ` ${marks}` : ''}`);
    }
    lines.push('  }');
  }
  lines.push('```');
  return lines.join('\n');
}

function render(catalog) {
  const tables = [...new Set(catalog.columns.map((c) => c.table))].sort();
  const missing = tables.filter((table) => !TABLES[table]);
  const stale = Object.keys(TABLES).filter((table) => !tables.includes(table));
  if (missing.length || stale.length) {
    throw new Error(`Anotaciones desfasadas. Sin anotar: ${missing.join(', ')}. Sobran: ${stale.join(', ')}`);
  }
  const out = [
    '# Modelo de datos: diagrama entidad-relación y diccionario',
    '',
    '> Generado por `backend/scripts/generate-data-dictionary.js` desde el catálogo de PostgreSQL tras',
    '> aplicar las migraciones. No editar a mano. Sustituye al DER preliminar de `08-arquitectura.md` y',
    '> al diccionario parcial de `21-contratos-agentes-y-datos-ia.md`.',
    '',
    `Esquema \`public\`: ${tables.length} tablas. Las tablas de control de migraciones viven en \`seguria_meta\`,`,
    'sin acceso para el rol de la aplicación.',
    '',
    '## 1. Clasificación, propiedad y conservación',
    '',
    'No hay plazos de conservación aprobados: la política para datos reales sigue pendiente de validación',
    'jurídica (ADR 0017 y 0027). Solo se usan datos sintéticos.',
    '',
    row('Tabla', 'Dominio', 'Clasificación', 'Propietario y aislamiento', 'Cifrado o protección', 'Al dar de baja'),
    row('---', '---', '---', '---', '---', '---'),
    ...tables.map((t) => {
      const a = TABLES[t];
      return row(`\`${t}\``, GROUPS[a.group], a.classification, a.owner, a.protection, a.erasure);
    }),
    '',
    '## 2. Diagramas entidad-relación por dominio',
    '',
    'Cada diagrama muestra las tablas del dominio con sus columnas y las relaciones que parten de ellas;',
    'las tablas de otros dominios aparecen solo por nombre.',
  ];
  for (const [group, title] of Object.entries(GROUPS)) {
    const names = tables.filter((t) => TABLES[t].group === group);
    if (names.length) out.push('', `### ${title}`, '', diagram(names, catalog));
  }
  out.push('', '## 3. Diccionario de datos');
  for (const table of tables) {
    const keys = catalog.constraints.filter((k) => k.table === table);
    out.push('', `### ${table}`, '', TABLES[table].purpose, '');
    out.push(row('Columna', 'Tipo', 'Nulo', 'Valor por defecto', 'Clave'), row('---', '---', '---', '---', '---'));
    for (const column of catalog.columns.filter((c) => c.table === table)) {
      const marks = keys
        .filter((k) => ['p', 'f', 'u'].includes(k.type) && k.columns.includes(column.column))
        .map((k) => {
          const label = { p: 'PK', f: `FK → ${k.target}`, u: 'UNIQUE' }[k.type];
          return k.columns.length > 1 ? `${label} (compuesta)` : label;
        });
      out.push(
        row(column.column, column.type, column.nullable ? 'sí' : 'no', column.default, [...new Set(marks)].join('; ')),
      );
    }
    const section = (title, items) => {
      if (items.length) out.push('', `${title}:`, '', ...items.map((item) => `- ${item}`));
    };
    section(
      'Restricciones',
      keys.map((k) => `\`${k.name}\`: \`${cell(k.definition)}\``),
    );
    section(
      'Índices',
      catalog.indexes
        .filter((i) => i.table === table)
        .map((i) => `\`${i.name}\`: \`${i.definition.replace(/^CREATE (UNIQUE )?INDEX \S+ ON public\./, '$1')}\``),
    );
    section(
      'Disparadores',
      catalog.triggers.filter((t) => t.table === table).map((t) => `\`${t.name}\` → \`${t.function}()\``),
    );
  }
  return `${out.join('\n')}\n`;
}

async function readCatalog(sequelize) {
  const catalog = {};
  for (const [name, sql] of Object.entries(QUERIES)) catalog[name] = (await sequelize.query(sql))[0];
  return catalog;
}

async function main() {
  const { missing, conflicts, unexpected } = loadEnvFilesStrict(path.resolve(__dirname, '..'), ['.env.test']);
  if (missing.length || conflicts.length || unexpected.length) throw new Error('Entorno de pruebas no disponible');
  const { sequelize } = require('../src/database/models');
  try {
    const identity = (await sequelize.query(IDENTITY_SQL))[0][0];
    const problems = checkTestIdentity(identity, 'app');
    if (problems.length) throw new Error(`Solo se lee seguria_test: ${problems.join('; ')}`);
    fs.writeFileSync(OUTPUT, render(await readCatalog(sequelize)));
    console.log(`Documento generado: ${path.relative(process.cwd(), OUTPUT)}`);
  } finally {
    await sequelize.close();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { OUTPUT, readCatalog, render };
