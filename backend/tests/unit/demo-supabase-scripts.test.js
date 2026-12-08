// Scripts operativos de credenciales demo (backend/scripts/demo-supabase). Sin red ni Supabase.
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { scramSha256Verifier, generateSecret, VERIFIER_PATTERN } = require('../../scripts/demo-supabase/scram');
const { buildRolePasswordSql, main: generateMain } = require('../../scripts/demo-supabase/generar-sql-contrasenas');
const { createDemoEnvFiles } = require('../../scripts/demo-supabase/crear-env-demo');
const { main: verifyMain, MAX_ATTEMPTS, safeError } = require('../../scripts/demo-supabase/verificar-roles');

const scriptsDir = path.resolve(__dirname, '..', '..', 'scripts', 'demo-supabase');
const backendDir = path.resolve(__dirname, '..', '..');
const hmac = (key, message) => crypto.createHmac('sha256', key).update(message).digest();
const APP_PW = 'hW5_eTr8YuIoP2aSdF6gHjK9lZxC-vBnM3qL7wE1rTy';
const MIG_PW = 'Qp3-zXc9VbNm4LkJh7GfD1sAaS6dF8gHjK2lZxC5vBn';

describe('SCRAM-SHA-256 con el vector público de la RFC 7677', () => {
  // RFC 7677 §3: usuario "user", contraseña "pencil", i=4096.
  const salt = Buffer.from('W22ZaJ0SNY7soEsUEjb6gQ==', 'base64');
  const authMessage = [
    'n=user,r=rOprNGfwEbeRWgbNEkqO',
    'r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0,s=W22ZaJ0SNY7soEsUEjb6gQ==,i=4096',
    'c=biws,r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0',
  ].join(',');

  test('el verificador reproduce el ClientProof y la ServerSignature publicados', () => {
    const [, , keys] = scramSha256Verifier('pencil', { salt, iterations: 4096 }).split('$');
    const [storedB64, serverB64] = keys.split(':');
    const salted = crypto.pbkdf2Sync('pencil', salt, 4096, 32, 'sha256');
    const clientKey = hmac(salted, 'Client Key');
    const storedKey = Buffer.from(storedB64, 'base64');
    expect(crypto.createHash('sha256').update(clientKey).digest().equals(storedKey)).toBe(true);
    const signature = hmac(storedKey, authMessage);
    const proof = Buffer.from(clientKey.map((byte, i) => byte ^ signature[i])).toString('base64');
    expect(proof).toBe('dHzbZapWIk4jUhN+Ute9ytag9zjfMHgsqmmiz7AndVQ=');
    expect(hmac(Buffer.from(serverB64, 'base64'), authMessage).toString('base64')).toBe(
      '6rriTRBi23WpRR/wtup+mMhUZUn/dB5nLTJRsjl95G4=',
    );
  });

  test('formato PostgreSQL y sal distinta en cada llamada', () => {
    const a = scramSha256Verifier(APP_PW);
    expect(a).toMatch(VERIFIER_PATTERN);
    expect(a.startsWith('SCRAM-SHA-256$4096:')).toBe(true);
    expect(scramSha256Verifier(APP_PW)).not.toBe(a);
  });

  test('entradas inválidas se rechazan sin revelar la contraseña', () => {
    const secret = 'con espacio y ñ';
    expect(() => scramSha256Verifier(secret)).toThrow(/ASCII/);
    try {
      scramSha256Verifier(secret);
    } catch (error) {
      expect(error.message).not.toContain(secret);
    }
    expect(() => scramSha256Verifier('')).toThrow();
    expect(() => scramSha256Verifier(42)).toThrow();
    expect(() => scramSha256Verifier(APP_PW, { iterations: 1000 })).toThrow(/Iteraciones/);
    expect(() => scramSha256Verifier(APP_PW, { salt: Buffer.alloc(4) })).toThrow(/sal/);
  });

  test('generateSecret: Base64URL de 43 caracteres y no repetido', () => {
    const s = generateSecret(32);
    expect(s).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(generateSecret(32)).not.toBe(s);
  });
});

describe('generación del SQL de roles', () => {
  test('transacción con dos ALTER ROLE y sin contraseñas en claro', () => {
    const sql = buildRolePasswordSql(APP_PW, MIG_PW);
    expect(sql).toMatch(/^\\set ON_ERROR_STOP on\nBEGIN;\nALTER ROLE seguria_demo_app PASSWORD 'SCRAM-SHA-256\$/);
    expect(sql).toMatch(/ALTER ROLE seguria_demo_migrator PASSWORD 'SCRAM-SHA-256\$[^']+';\nCOMMIT;\n$/);
    expect(sql).not.toContain(APP_PW);
    expect(sql).not.toContain(MIG_PW);
  });

  test('contraseñas iguales o verificador malformado → error', () => {
    expect(() => buildRolePasswordSql(APP_PW, APP_PW)).toThrow(/distintas/);
    expect(() => buildRolePasswordSql(APP_PW, MIG_PW, () => "x'; DROP ROLE y; --")).toThrow(/formato inesperado/);
  });

  describe('main (archivos temporales sintéticos)', () => {
    let dir;
    let logSpy;
    beforeEach(() => {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seguria-test-'));
      logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    });
    afterEach(() => {
      logSpy.mockRestore();
      fs.rmSync(dir, { recursive: true, force: true });
    });

    test('escribe el SQL sin imprimir secretos y no sobrescribe', () => {
      fs.writeFileSync(path.join(dir, '.env.demo'), `DB_APP_PASSWORD=${APP_PW}\n`);
      fs.writeFileSync(path.join(dir, '.env.demo.migrations'), `DB_MIGRATOR_PASSWORD=${MIG_PW}\n`);
      const out = path.join(dir, 'roles.sql');
      generateMain(['--backend', dir, '--out', out]);
      expect(fs.readFileSync(out, 'utf8')).toMatch(/ALTER ROLE seguria_demo_app/);
      expect(logSpy.mock.calls.flat().join()).not.toMatch(/SCRAM|hW5_/);
      expect(() => generateMain(['--backend', dir, '--out', out])).toThrow(/EEXIST/);
    });

    test('archivo ausente o formato inválido: error sin valores sensibles', () => {
      expect(() => generateMain(['--backend', dir, '--out', path.join(dir, 'x.sql')])).toThrow(
        /No se pudo leer \.env\.demo\./,
      );
      fs.writeFileSync(path.join(dir, '.env.demo'), 'DB_APP_PASSWORD=corta-pero-secreta\n');
      fs.writeFileSync(path.join(dir, '.env.demo.migrations'), `DB_MIGRATOR_PASSWORD=${MIG_PW}\n`);
      try {
        generateMain(['--backend', dir, '--out', path.join(dir, 'x.sql')]);
        throw new Error('debía fallar');
      } catch (error) {
        expect(error.message).toMatch(/DB_APP_PASSWORD: formato inesperado/);
        expect(error.message).not.toContain('corta-pero-secreta');
      }
      expect(fs.existsSync(path.join(dir, 'x.sql'))).toBe(false);
      expect(() => generateMain([])).toThrow(/Uso/);
    });
  });
});

describe('creación de .env.demo*', () => {
  const REF = 'abcdefghijklmnopqrst';
  const HOST = 'aws-0-us-west-2.pooler.supabase.com';
  let dir;
  let ca;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seguria-env-'));
    ca = path.join(dir, 'ca.crt');
    fs.writeFileSync(ca, 'sintetica');
    for (const f of ['.env.demo.example', '.env.demo.migrations.example']) {
      fs.copyFileSync(path.join(backendDir, f), path.join(dir, f));
    }
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  test('genera ambos archivos con secretos distintos y sin sobrescribir', () => {
    let n = 0;
    const secret = (bytes) => `${String(++n).padStart(2, '0')}${'x'.repeat(bytes)}`;
    const [app, mig] = createDemoEnvFiles({ backend: dir, projectRef: REF, poolerHost: HOST, caFile: ca, secret });
    const appText = fs.readFileSync(app, 'utf8');
    expect(appText).toContain(`DB_APP_USER=seguria_demo_app.${REF}`);
    expect(appText).toMatch(/^DB_APP_PASSWORD=01x+$/m);
    expect(fs.readFileSync(mig, 'utf8')).toMatch(/^DB_MIGRATOR_PASSWORD=02x+$/m);
    expect(() => createDemoEnvFiles({ backend: dir, projectRef: REF, poolerHost: HOST, caFile: ca })).toThrow(/EEXIST/);
  });

  test('si el segundo archivo ya existe, no deja el primero huérfano', () => {
    fs.writeFileSync(path.join(dir, '.env.demo.migrations'), 'previo');
    expect(() => createDemoEnvFiles({ backend: dir, projectRef: REF, poolerHost: HOST, caFile: ca })).toThrow(/EEXIST/);
    expect(fs.existsSync(path.join(dir, '.env.demo'))).toBe(false);
    expect(fs.readFileSync(path.join(dir, '.env.demo.migrations'), 'utf8')).toBe('previo');
  });

  test.each([
    [{ projectRef: 'corto' }, /project-ref/],
    [{ poolerHost: 'evil.example.com' }, /pooler-host/],
    [{ caFile: 'relativa.crt' }, /ca-file/],
    [{ caFile: path.join(os.tmpdir(), 'no-existe-ca.crt') }, /ca-file/],
  ])('parámetros inválidos %#', (override, message) => {
    expect(() =>
      createDemoEnvFiles({ backend: dir, projectRef: REF, poolerHost: HOST, caFile: ca, ...override }),
    ).toThrow(message);
  });
});

describe('verificación de roles con reintento acotado', () => {
  let dir;
  let logSpy;
  const writeEnv = () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seguria-verify-'));
    fs.writeFileSync(path.join(dir, 'ca.crt'), 'sintetica');
    const common = `DB_HOST=h\nDB_PORT=5432\nDB_NAME=postgres\nSUPABASE_PROJECT_REF=abcdefghijklmnopqrst\nDB_SSL_CA_FILE=${path.join(dir, 'ca.crt')}\n`;
    fs.writeFileSync(path.join(dir, '.env.demo'), `${common}DB_APP_USER=a\nDB_APP_PASSWORD=${APP_PW}\n`);
    fs.writeFileSync(
      path.join(dir, '.env.demo.migrations'),
      `${common}DB_MIGRATOR_USER=m\nDB_MIGRATOR_PASSWORD=${MIG_PW}\n`,
    );
  };
  beforeEach(() => {
    writeEnv();
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => {
    logSpy.mockRestore();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const failingClient = (counter) =>
    class {
      constructor(config) {
        this.config = config;
      }
      async connect() {
        counter.n += 1;
        const error = new Error(`fallo con ${this.config.password}`);
        error.code = '28P01';
        throw error;
      }
      async end() {}
    };

  test('máximo de intentos por rol, espera entre ellos y errores sin secretos', async () => {
    const counter = { n: 0 };
    const sleep = jest.fn(async () => {});
    const ok = await verifyMain(['--backend', dir, '--attempts', '99', '--delay-ms', '0'], {
      Client: failingClient(counter),
      sleep,
    });
    expect(ok).toBe(false);
    expect(counter.n).toBe(2 * MAX_ATTEMPTS);
    expect(sleep).toHaveBeenCalledTimes(2 * (MAX_ATTEMPTS - 1));
    const printed = logSpy.mock.calls.flat().join('');
    expect(printed).toContain('28P01');
    expect(printed).not.toContain(APP_PW);
    expect(printed).not.toContain(MIG_PW);
  });

  test('éxito inmediato: un intento por rol, sin esperas', async () => {
    const queries = [];
    class OkClient {
      async connect() {}
      async query(sql) {
        queries.push(sql);
        if (/current_database\(\) db/.test(sql)) {
          return {
            rows: [
              {
                db: 'postgres',
                cu: 'm',
                su: 'm',
                sch: 'seguria',
                sp: 'seguria',
                marcador: 'seguria:demo:abcdefghijklmnopqrst',
              },
            ],
          };
        }
        if (/pg_stat_ssl/.test(sql)) return { rows: [{ ssl: true }] };
        return { rows: [{}] };
      }
      async end() {}
    }
    const sleep = jest.fn();
    expect(await verifyMain(['--backend', dir], { Client: OkClient, sleep })).toBe(true);
    expect(sleep).not.toHaveBeenCalled();
    expect(queries.every((q) => /^\s*SELECT/i.test(q))).toBe(true);
  });

  test('safeError nunca devuelve objetos de configuración', () => {
    expect(safeError({ code: 'ECONNREFUSED', config: { password: APP_PW } })).toBe('ECONNREFUSED');
    expect(safeError(undefined)).toBe('error');
  });

  test('falta de archivo: error genérico', async () => {
    fs.rmSync(path.join(dir, '.env.demo'));
    await expect(verifyMain(['--backend', dir], { Client: failingClient({ n: 0 }) })).rejects.toThrow(
      /No se pudo leer \.env\.demo\./,
    );
    await expect(verifyMain([])).rejects.toThrow(/Uso/);
  });
});

describe('Set-DemoRolePasswords.ps1 (invariantes de seguridad)', () => {
  const script = fs.readFileSync(path.join(scriptsDir, 'Set-DemoRolePasswords.ps1'), 'utf8');
  const execCode = script.replace(/<#[\s\S]*?#>/, '');

  test('elimina el temporal y las variables PG* en finally, con ACL restringida', () => {
    expect(execCode).toMatch(/finally\s*\{[\s\S]*Remove-Item -LiteralPath \$workDir -Recurse -Force/);
    expect(execCode).toMatch(/finally\s*\{[\s\S]*Remove-Item "Env:\$v"/);
    expect(execCode).toMatch(/icacls\.exe \$workDir \/inheritance:r \/grant:r/);
  });

  test('sin portapapeles, sin PGPASSWORD ni -W, TLS verify-full y psql con ON_ERROR_STOP', () => {
    expect(execCode).not.toMatch(/Set-Clipboard|Get-Clipboard|PGPASSWORD|PGPASSFILE| -W\b/);
    expect(execCode).toMatch(/PGSSLMODE'? = 'verify-full'/);
    expect(execCode).toMatch(/-v ON_ERROR_STOP=1 -f/);
  });

  test('sin rutas personales, project ref, hosts reales ni caracteres no ASCII (PowerShell 5.1)', () => {
    for (const file of fs.readdirSync(scriptsDir)) {
      const text = fs.readFileSync(path.join(scriptsDir, file), 'utf8');
      expect(text).not.toMatch(/C:\\Users|OneDrive|nnqvqffo|aws-1-us-west-2/i);
      if (file.endsWith('.ps1')) expect([...text].every((c) => c.codePointAt(0) < 128)).toBe(true);
    }
  });
});
