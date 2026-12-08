// Dispara un workflow SIN n8n: toma la ruta y el método del JSON versionado y firma con la misma
// función que usa el backend para verificar. Solo hacia una API local. El secreto no se imprime.
// Uso: SEGURIA_AUTOMATION_SECRET=... node scripts/trigger-automation.js claim-deadlines [url]
const fs = require('node:fs');
const path = require('node:path');
const { sign } = require('../src/modules/notifications/automation-signature');

const WORKFLOWS = Object.freeze({
  'policy-processing': '01-procesamiento-polizas.json',
  'claim-deadlines': '02-recordatorios-tramites.json',
  'policy-renewals': '03-recordatorios-renovacion.json',
});
const DIRECTORY = path.resolve(__dirname, '../../automation/n8n-workflows');

function buildRequest(name, { secret, apiUrl }) {
  if (!Object.hasOwn(WORKFLOWS, name))
    throw new Error(`Workflow desconocido. Use: ${Object.keys(WORKFLOWS).join(', ')}`);
  if (!secret) throw new Error('Falta SEGURIA_AUTOMATION_SECRET en el entorno.');
  if (!['127.0.0.1', 'localhost'].includes(new URL(apiUrl).hostname)) throw new Error('Solo se admite una API local.');
  const { nodes } = JSON.parse(fs.readFileSync(path.join(DIRECTORY, WORKFLOWS[name]), 'utf8'));
  const route = nodes[1].parameters.assignments.assignments.find((item) => item.name === 'path').value;
  const timestamp = Math.floor(Date.now() / 1000).toString();
  return {
    url: new URL(route, apiUrl).href,
    options: {
      method: nodes[3].parameters.method,
      headers: { 'X-SegurIA-Timestamp': timestamp, 'X-SegurIA-Signature': sign(secret, timestamp, route) },
    },
  };
}

async function main([name, apiUrl = 'http://127.0.0.1:3001']) {
  const { url, options } = buildRequest(name, { secret: process.env.SEGURIA_AUTOMATION_SECRET, apiUrl });
  const response = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(60_000) });
  process.stdout.write(`${response.status} ${await response.text()}\n`);
  if (!response.ok) process.exitCode = 1;
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}

module.exports = { WORKFLOWS, buildRequest, main };
