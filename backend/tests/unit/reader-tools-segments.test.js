// Diseño de PolicyReader (643a38f, 2026-12-10): una lectura por segmentos recibe solo sus páginas.
// No consulta metadatos del documento completo ni recupera análisis anteriores: ambas herramientas
// no están disponibles cuando la entrada trae segmentNumber.
require('../../src/modules/insurance-intelligence/agents/tools/reader-tools');
const { getTool } = require('../../src/modules/insurance-intelligence/agents/tool-registry');

const whole = { input: { pages: [] }, scope: { version: { versionId: 'v1' } } };
const segment = { input: { pages: [], segmentNumber: 1, segmentCount: 2 }, scope: { version: { versionId: 'v1' } } };

describe('herramientas de PolicyReader según el tipo de lectura', () => {
  test.each(['consultar_documento', 'recuperar_analisis_anterior'])('%s: disponible en lectura completa', (name) => {
    expect(getTool(name).available(whole)).toBe(true);
  });

  test.each(['consultar_documento', 'recuperar_analisis_anterior'])('%s: NO disponible en un segmento', (name) => {
    expect(getTool(name).available(segment)).toBe(false);
  });

  test('leer_paginas sigue disponible en un segmento', () => {
    expect(getTool('leer_paginas').available(segment)).toBe(true);
  });
});
