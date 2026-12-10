// Una lectura contractual no tiene versión de póliza: no puede heredar datos de ninguna versión.
const { AiInteraction } = require('../../src/database/models');
const interactions = require('../../src/modules/insurance-intelligence/interaction.service');
const { toolsFor } = require('../../src/modules/insurance-intelligence/agents/tool-registry');
const { getAgent } = require('../../src/modules/insurance-intelligence/agents/definitions');
require('../../src/modules/insurance-intelligence/agents/runtime');

const offered = (agentId, versionId) => {
  const agent = getAgent(agentId);
  const run = { agent, scope: { version: { versionId } }, shared: { userText: '' }, input: {}, depth: 0 };
  return toolsFor(agent.id, agent.tools, run).map((tool) => tool.name);
};

afterEach(() => jest.restoreAllMocks());

test('sin versión, PolicyReader no recibe herramientas que leen datos de una versión', () => {
  expect(offered('policy_reader', null)).toEqual(expect.arrayContaining(['consultar_documento', 'leer_paginas']));
  expect(offered('policy_reader', null)).not.toEqual(expect.arrayContaining(['buscar_clausulas']));
  expect(offered('policy_reader', null)).not.toContain('recuperar_analisis_anterior');
  expect(offered('policy_reader', 'version-1')).toEqual(
    expect.arrayContaining(['buscar_clausulas', 'recuperar_analisis_anterior']),
  );
});

test('sin versión no se consulta ningún análisis anterior', async () => {
  const find = jest.spyOn(AiInteraction, 'findOne');

  await expect(
    interactions.findLatestResult({ userId: 'owner', role: 'insured' }, 'policy_reader', null),
  ).resolves.toBeNull();
  expect(find).not.toHaveBeenCalled();
});
