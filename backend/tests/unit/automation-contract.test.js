const crypto = require('node:crypto');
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

test.each(files)('%s firma como espera el backend, sin código, secretos ni acceso directo', (file) => {
  const text = fs.readFileSync(path.join(directory, file), 'utf8');
  const workflow = JSON.parse(text);
  expect(workflow.active).toBe(false);
  // Sin nodos de código ni acceso al entorno de n8n; la clave vive en una credencial cifrada.
  expect(text).not.toMatch(/api\.resend\.com|deepseek|postgres|Bearer|re_[A-Za-z0-9]{8}|\$env|require\(|hmacSecret/i);
  expect(workflow.nodes.map((node) => node.type.split('.')[1])).toEqual([
    'scheduleTrigger',
    'set',
    'crypto',
    'httpRequest',
    'manualTrigger',
  ]);
  expect(workflow.connections['Ejecucion manual'].main[0][0].node).toBe('Preparar');
  const [schedule, prepare, signer, http] = workflow.nodes;
  // ADR 0026: recordatorios diarios en hora de Costa Rica.
  expect(workflow.settings.timezone).toBe('America/Costa_Rica');
  expect(schedule.parameters.rule.interval[0].field).toBe(file.startsWith('01') ? 'minutes' : 'days');
  expect(http.parameters.headerParameters.parameters.map((h) => h.name)).toContain('X-SegurIA-Execution-Id');
  expect(signer.parameters).toMatchObject({ action: 'hmac', type: 'SHA256', encoding: 'hex' });
  expect(signer.credentials).toEqual({ crypto: { id: 'seguriaHmac', name: 'SegurIA HMAC' } });
  expect(http.parameters.options.redirect.redirect.followRedirects).toBe(false);

  // Reproduce las expresiones de n8n y comprueba que el backend acepta el resultado.
  const values = Object.fromEntries(prepare.parameters.assignments.assignments.map((a) => [a.name, a.value]));
  values.timestamp = String(Math.floor(Date.now() / 1000));
  const render = (template) =>
    template
      .replace(/^=/, '')
      .replace('{{ $execution.id }}', '1')
      .replace(/\{\{ \$json\.(\w+) \}\}/g, (_, key) => values[key]);
  values.signature = crypto.createHmac('sha256', secret).update(render(signer.parameters.value)).digest('hex');
  const headers = Object.fromEntries(http.parameters.headerParameters.parameters.map((h) => [h.name, render(h.value)]));
  expect(new URL(render(http.parameters.url)).hostname).toBe('host.docker.internal');
  expect(contract.paths).toHaveProperty([values.path, 'post']);
  expect(
    verify({
      secret,
      timestamp: headers['X-SegurIA-Timestamp'],
      signature: headers['X-SegurIA-Signature'],
      path: values.path,
    }),
  ).toBe(true);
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
