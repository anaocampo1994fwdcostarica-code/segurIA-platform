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
