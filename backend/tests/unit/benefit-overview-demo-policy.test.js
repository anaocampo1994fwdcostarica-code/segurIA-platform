// «Mis beneficios» con la póliza PDF de la demostración (sintética): el límite y la cobertura salen de
// las tablas «Plan y sumas aseguradas» y «Participación del asegurado», no solo de la tabla «Incluye».
const fs = require('node:fs');
const path = require('node:path');
const { readPages } = require('../../src/modules/document-management/document-storage.service');
const { buildBenefitOverview } = require('../../src/modules/insurance-intelligence/benefit-overview');

const PDF = path.resolve(
  __dirname,
  '../../../docs/demo/Poliza_SegurVida_Medico_Integral_Empresarial_v1.0_2026-12-12.pdf',
);
let overview;
const benefit = (name) => overview.benefits.find((item) => item.name === name);

beforeAll(async () => {
  const { pages } = await readPages(fs.readFileSync(PDF));
  overview = buildBenefitOverview(pages, {});
}, 30_000);

describe('póliza de demostración', () => {
  test('Hospitalización: sublímite UCI de la tabla de sumas y coaseguro 10 % en la red / 30 % fuera', () => {
    const item = benefit('Hospitalización');
    expect(item.limit).toMatchObject({ kind: 'money' });
    expect(item.limit.text).toMatch(/UCI ₡12\.000\.000/);
    expect(item.coverage).toMatchObject({
      kind: 'policy_coinsurance',
      percent: 90,
      outOfNetworkPercent: 70,
      label: 'según el coaseguro de su póliza',
    });
    // La cobertura cita las filas de la tabla de donde se derivó.
    expect(item.extraSources.map((source) => source.quote).join(' ')).toMatch(/Coaseguro hospitalario en red.*10%/);
    expect(item.extraSources.map((source) => source.quote).join(' ')).toMatch(
      /Coaseguro hospitalario fuera de red.*30%/,
    );
  });

  test('Medicamentos y Diagnóstico: cobertura derivada de su propio coaseguro, rotulada como tal', () => {
    expect(benefit('Medicamentos').coverage).toMatchObject({
      kind: 'benefit_coinsurance',
      percent: 80,
      label: expect.stringMatching(/coaseguro indicado para este beneficio.*después del deducible/),
    });
    expect(benefit('Diagnóstico').coverage).toMatchObject({ kind: 'benefit_coinsurance', percent: 90 });
  });

  test('no se inventa cobertura: sin coaseguro propio, solo fuera de red o internacional queda sin cobertura', () => {
    // «Consulta fuera de red 30 %» no es la cobertura general de la consulta.
    expect(benefit('Consulta externa').coverage).toBeNull();
    // «Urgencia internacional 20 %» no es la de las urgencias locales.
    expect(benefit('Urgencias').coverage).toBeNull();
    expect(benefit('Cirugía').coverage).toBeNull();
  });

  test('una fila no se aplica a otro beneficio por parecerse al nombre (ambulatorio ≠ ambulancia)', () => {
    expect(benefit('Ambulancia terrestre').coverage).toBeNull();
    expect(benefit('Dental accidental').coverage).toBeNull();
    expect(benefit('Rehabilitación').coverage).toBeNull();
  });

  test('conserva los límites en dinero que ya se leían', () => {
    expect(benefit('Consulta externa').limit.text).toMatch(/₡600\.000/);
    expect(benefit('Medicamentos').limit.text).toMatch(/₡1\.200\.000/);
  });
});
