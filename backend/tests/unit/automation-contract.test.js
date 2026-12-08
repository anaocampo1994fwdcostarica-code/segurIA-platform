const fs = require('node:fs');
const path = require('node:path');
const { verify } = require('../../src/modules/notifications/automation-signature');
const contract = require('../../openapi/seguria.openapi.json');

const directory = path.resolve(__dirname, '../../../automation/n8n-workflows');
const files = fs.readdirSync(directory).filter((name) => name.endsWith('.json'));
const secret = 'secreto-sintetico-solo-para-pruebas';

test('existen exactamente los tres workflows oficiales', () => {
  expect(files).toHaveLength(3);
});

test.each(files)('%s firma como espera el backend, sin secretos ni acceso directo', (file) => {
  const text = fs.readFileSync(path.join(directory, file), 'utf8');
  const workflow = JSON.parse(text);
  expect(workflow.active).toBe(false);
  expect(text).not.toMatch(/api\.resend\.com|postgres|Bearer|re_[A-Za-z0-9]{8}|credentials/i);
  expect(workflow.nodes.map((node) => node.type.split('.')[1])).toEqual(['scheduleTrigger', 'code', 'httpRequest']);

  const run = new Function('require', '$env', workflow.nodes[1].parameters.jsCode);
  const [{ json }] = run(require, { SEGURIA_AUTOMATION_SECRET: secret, SEGURIA_API_URL: 'http://backend' });
  const endpoint = new URL(json.url).pathname;
  expect(contract.paths).toHaveProperty([endpoint, 'post']);
  expect(verify({ secret, timestamp: json.timestamp, signature: json.signature, path: endpoint })).toBe(true);
});

describe('disparador local (preparación de M16)', () => {
  const { WORKFLOWS, buildRequest } = require('../../scripts/trigger-automation');
  const options = { secret, apiUrl: 'http://127.0.0.1:3001' };

  test('cubre los tres workflows versionados', () => {
    expect(Object.values(WORKFLOWS).sort()).toEqual([...files].sort());
  });

  test.each(Object.keys(WORKFLOWS))('%s produce una petición que el backend verifica', (name) => {
    const { url, options: request } = buildRequest(name, options);
    expect(request.method).toBe('POST');
    expect(
      verify({
        secret,
        timestamp: request.headers['X-SegurIA-Timestamp'],
        signature: request.headers['X-SegurIA-Signature'],
        path: new URL(url).pathname,
      }),
    ).toBe(true);
  });

  test.each([
    ['otro', options],
    ['claim-deadlines', { ...options, secret: undefined }],
    ['claim-deadlines', { ...options, apiUrl: 'https://api.example.test' }],
  ])('rechaza %s con una configuración insegura', (name, config) => {
    expect(() => buildRequest(name, config)).toThrow();
  });
});

describe('ejecución del disparador', () => {
  const { main } = require('../../scripts/trigger-automation');
  const previous = process.env.SEGURIA_AUTOMATION_SECRET;
  afterEach(() => {
    delete global.fetch;
    process.exitCode = 0;
    if (previous === undefined) delete process.env.SEGURIA_AUTOMATION_SECRET;
    else process.env.SEGURIA_AUTOMATION_SECRET = previous;
  });

  test.each([
    [200, 0],
    [401, 1],
  ])('informa la respuesta %i sin imprimir el secreto', async (status, exitCode) => {
    process.env.SEGURIA_AUTOMATION_SECRET = secret;
    global.fetch = jest.fn().mockResolvedValue({ ok: status === 200, status, text: async () => '{}' });
    const write = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    await main(['claim-deadlines']);
    expect(global.fetch.mock.calls[0][0]).toBe('http://127.0.0.1:3001/api/internal/notifications/claim-deadlines');
    expect(write.mock.calls.flat().join('')).toBe(`${status} {}\n`);
    expect(global.fetch.mock.calls[0][1].redirect).toBe('error');
    expect(process.exitCode ?? 0).toBe(exitCode);
  });
});
