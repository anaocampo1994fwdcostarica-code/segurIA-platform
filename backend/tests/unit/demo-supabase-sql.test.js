// Lectura ESTÁTICA de los scripts SQL de Supabase demo (ADR 0020). No ejecuta SQL ni usa red.
const fs = require('node:fs');
const path = require('node:path');

const dir = path.resolve(__dirname, '../../src/database/setup');
const read = (name) => fs.readFileSync(path.join(dir, name), 'utf8');
const code = (sql) =>
  sql
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');

describe('setup-demo-supabase.sql', () => {
  const sql = read('setup-demo-supabase.sql');
  const body = code(sql);

  test('activa ON_ERROR_STOP antes de cualquier sentencia', () => {
    const first = body.split('\n').find((line) => line.trim() !== '');
    expect(first.trim()).toBe('\\set ON_ERROR_STOP on');
  });

  test('project_ref ausente o inválido provoca un error explícito (código ≠ 0), nunca \\quit', () => {
    expect(body).not.toMatch(/\\q(uit)?\b/);
    expect(body).toMatch(
      /\\if :\{\?project_ref\}\s*\\else\s*\\echo '[^']*'\s*DO \$\$ BEGIN RAISE EXCEPTION '[^']*falta project_ref'; END \$\$;\s*\\endif/,
    );
    expect(body).toMatch(
      /\\if :ref_ok\s*\\else\s*\\echo '[^']*'\s*DO \$\$ BEGIN RAISE EXCEPTION '[^']*project_ref inválido'; END \$\$;\s*\\endif/,
    );
  });

  test('las comprobaciones de project_ref van antes del primer BEGIN y de cualquier GRANT/CREATE', () => {
    const guard = body.indexOf('project_ref inválido');
    expect(guard).toBeGreaterThan(0);
    for (const marker of ['BEGIN;', 'CREATE ROLE', 'GRANT ', 'CREATE SCHEMA']) {
      expect(body.indexOf(marker)).toBeGreaterThan(guard);
    }
  });

  test('no contiene contraseñas ni las asigna; documenta ON_ERROR_STOP=1 y desaconseja --single-transaction', () => {
    expect(body).not.toMatch(/PASSWORD\s+'/i);
    expect(body).not.toMatch(/^\s*\\password/m);
    expect(sql).toMatch(/-v ON_ERROR_STOP=1/);
    expect(sql).toMatch(/NO usar --single-transaction/);
  });

  test('aplicación sin TRUNCATE/REFERENCES/TRIGGER y REVOKE EXECUTE a PUBLIC en funciones futuras', () => {
    expect(body).not.toMatch(/GRANT[^;]*(TRUNCATE|REFERENCES|TRIGGER|ALL PRIVILEGES)[^;]*seguria_demo_app/);
    expect(body).toMatch(
      /ALTER DEFAULT PRIVILEGES FOR ROLE seguria_demo_migrator\s+REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC/,
    );
    expect(body).toMatch(/REVOKE seguria_demo_migrator FROM postgres;/);
  });
});

describe('verify-demo-supabase.sql', () => {
  const sql = read('verify-demo-supabase.sql');
  const body = code(sql);

  test('solo lectura: BEGIN READ ONLY … ROLLBACK, sin DDL/DML ni COMMIT', () => {
    expect(body).toMatch(/\\endif\s*BEGIN TRANSACTION READ ONLY;/);
    expect(body.trim().endsWith('ROLLBACK;')).toBe(true);
    expect(body).not.toMatch(
      /\b(COMMIT|INSERT|UPDATE\s+\w+\s+SET|DELETE FROM|CREATE|ALTER|DROP|GRANT|REVOKE|TRUNCATE)\b(?![^']*')/,
    );
  });

  // Regresión: sin -v project_ref, psql deja ':'project_ref'' sin sustituir y el SQL falla con
  // "syntax error at or near ':'" a mitad de script, con la transacción ya abierta.
  describe('project_ref esperado', () => {
    const firstCode = body.split('\n').find((line) => line.trim() !== '');

    test('ON_ERROR_STOP primero y project_ref validado ANTES de abrir la transacción', () => {
      expect(firstCode.trim()).toBe('\\set ON_ERROR_STOP on');
      const guard = body.indexOf('project_ref inválido');
      expect(guard).toBeGreaterThan(0);
      expect(body.indexOf('BEGIN TRANSACTION READ ONLY;')).toBeGreaterThan(guard);
      expect(body.indexOf(":'project_ref'")).toBeGreaterThan(-1);
      expect(body).not.toMatch(/\\q(uit)?\b/);
    });

    test('ausencia o invalidez del ref provoca error explícito, igual que el setup', () => {
      expect(body).toMatch(
        /\\if :\{\?project_ref\}\s*\\else\s*\\echo '[^']*'\s*DO \$\$ BEGIN RAISE EXCEPTION '[^']*falta project_ref'; END \$\$;\s*\\endif/,
      );
      expect(body).toMatch(/SELECT :'project_ref' ~ '\^\[a-z\]\{20\}\$' AS ref_ok \\gset/);
      expect(body).toMatch(
        /\\if :ref_ok\s*\\else\s*\\echo '[^']*'\s*DO \$\$ BEGIN RAISE EXCEPTION '[^']*project_ref inválido'; END \$\$;\s*\\endif/,
      );
    });

    test('el ref solo se usa en SQL plano (psql no sustituye dentro de $$ … $$)', () => {
      const dollarBlocks = body.match(/\$\$[\s\S]*?\$\$/g) ?? [];
      for (const block of dollarBlocks) expect(block).not.toMatch(/:'?project_ref/);
    });

    test('el marcador se compara con el ref esperado, no con un valor deducido del propio marcador', () => {
      expect(body).toMatch(
        /obj_description\(to_regnamespace\('seguria'\)::oid, 'pg_namespace'\) = 'seguria:demo:' \|\| :'project_ref'/,
      );
      expect(body).not.toMatch(/split_part\(obj_description|substring\(obj_description/);
    });
  });

  test.each([
    ['pg_default_acl del migrador', /FROM pg_default_acl d CROSS JOIN LATERAL aclexplode\(d\.defaclacl\)/],
    ['tablas futuras: exactamente r,a,w,d', /ARRAY\['DELETE', 'INSERT', 'SELECT', 'UPDATE'\]/],
    ['tablas futuras: sin D/x/t/m', /privilege_type IN \('TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN'\)/],
    ['secuencias futuras: solo U,r', /privilege_type NOT IN \('USAGE', 'SELECT'\)/],
    ['funciones futuras: sin EXECUTE a PUBLIC', /defaclobjtype = 'f' AND grantee = 0 AND privilege_type = 'EXECUTE'/],
    ['app sin CREATE en seguria', /NOT has_schema_privilege\('seguria_demo_app', 'seguria', 'CREATE'\)/],
    ['app sin USAGE en seguria_meta', /NOT has_schema_privilege\('seguria_demo_app', 'seguria_meta', 'USAGE'\)/],
    ['app sin TRUNCATE en tablas existentes', /has_table_privilege\('seguria_demo_app', t, 'TRUNCATE'\)/],
    ['app sin UPDATE en secuencias', /has_sequence_privilege\('seguria_demo_app', s, 'UPDATE'\)/],
    ['roles Supabase sin USAGE', /'anon', 'authenticated', 'service_role'/],
    [
      'PUBLIC sin privilegios en esquemas',
      /aclexplode\(n\.nspacl\) a\s+WHERE n\.nspname IN \('seguria', 'seguria_meta'\) AND a\.grantee = 0/,
    ],
    ['app no miembro del migrador', /NOT pg_has_role\('seguria_demo_app', 'seguria_demo_migrator', 'MEMBER'\)/],
    ['postgres: solo membresía implícita ADMIN', /m\.inherit_option OR m\.set_option/],
    ['diagnóstico de la membresía del creador', /implícita del creador \(PG16\+\)/],
  ])('comprueba %s', (_name, pattern) => {
    expect(body).toMatch(pattern);
  });
});

// R109: la verificación remota debe seguir a las migraciones (tablas, disparadores y privilegios).
describe('verify-demo-supabase.sql · estado posterior a las migraciones', () => {
  const body = code(read('verify-demo-supabase.sql'));
  const migrationsDir = path.resolve(dir, '../migrations');
  const migrations = fs
    .readdirSync(migrationsDir)
    .map((name) => fs.readFileSync(path.join(migrationsDir, name), 'utf8'));
  const dictionary = fs.readFileSync(
    path.resolve(__dirname, '../../../docs/arquitectura/22-modelo-de-datos.md'),
    'utf8',
  );
  const listed = (cte) =>
    [
      ...body
        .split(`${cte}(nombre) AS (VALUES`)[1]
        .split('\n  ),')[0]
        .matchAll(/\('(\w+)'\)/g),
    ]
      .map((m) => m[1])
      .sort();

  test('lista exactamente las tablas del diccionario de datos', () => {
    const section = dictionary.split('## 3. Diccionario de datos')[1];
    const tables = [...section.matchAll(/^### (\w+)\s*$/gm)].map((m) => m[1]).sort();
    expect(tables.length).toBeGreaterThan(40);
    expect(listed('esperadas')).toEqual(tables);
  });

  test('incluye cada disparador con nombre literal creado por las migraciones', () => {
    const names = migrations.flatMap((source) =>
      [...source.matchAll(/CREATE (?:CONSTRAINT )?TRIGGER (\w+) /g)].map((m) => m[1]),
    );
    expect(listed('disparadores_esperados')).toEqual(expect.arrayContaining(names));
  });

  test.each([
    ['auditoría sin UPDATE', /NOT has_table_privilege\('seguria_demo_app', oid, 'UPDATE'\)\s+AND NOT/],
    ['catálogo de roles de solo lectura', /FROM tablas WHERE nombre = 'roles'/],
    ['guarda de roles en INSERT, UPDATE y DELETE', /\(tgtype & 28\) = 28/],
    ['search_path fijado', /'search_path=seguria, pg_temp' = ANY \(proconfig\)/],
    ['sin SECURITY DEFINER', /WHERE prosecdef/],
    ['TEMPORARY informado', /current_database\(\), 'TEMPORARY'/],
  ])('comprueba %s', (_name, pattern) => {
    expect(body).toMatch(pattern);
  });
});

describe('docs/despliegue/supabase-demo.md', () => {
  const guide = fs.readFileSync(path.resolve(__dirname, '../../../docs/despliegue/supabase-demo.md'), 'utf8');

  // Regresión: RandomNumberGenerator::Fill no existe en Windows PowerShell 5.1 (.NET Framework).
  test('el generador de contraseñas funciona en PowerShell 5.1 y no imprime el valor', () => {
    expect(guide).not.toMatch(/RandomNumberGenerator\]::Fill/);
    expect(guide).toMatch(/RandomNumberGenerator\]::Create\(\); \$rng\.GetBytes\(\$b\)/);
    expect(guide).toMatch(/TrimEnd\('='\)\.Replace\('\+','-'\)\.Replace\('\/','_'\) \| Set-Clipboard/);
  });
});
