// El SQL de proveedores de la demo es sintético, idempotente y verifica sus precondiciones.
const { PROVIDERS, render } = require('../../scripts/demo-supabase/generar-sql-proveedores');
const territories = require('../../../frontend/src/data/costaRicaTerritories.json');

test('seis proveedores médicos con especialidades variadas y una sola vez cada uno', () => {
  expect(PROVIDERS).toHaveLength(6);
  expect(new Set(PROVIDERS.map((p) => p.specialty)).size).toBe(6);
  expect(new Set(PROVIDERS.map((p) => p.key)).size).toBe(6);
});

test('provincia, cantón y distrito existen en el catálogo territorial y concuerdan con sus códigos', () => {
  for (const { place } of PROVIDERS) {
    const row = territories.find((item) => item.districtCode === place.codes[2]);
    expect(row).toMatchObject({
      province: place.province,
      canton: place.canton,
      district: place.district,
      provinceCode: place.codes[0],
      cantonCode: place.codes[1],
    });
  }
});

test('el SQL es transaccional, idempotente, sintético y aborta sin organización', () => {
  const sql = render();
  expect(sql).toMatch(/^-- .*\nBEGIN;\nSET LOCAL search_path = seguria;/);
  expect(sql.trimEnd().endsWith('COMMIT;')).toBe(true);
  expect(sql).toMatch(/RAISE EXCEPTION/);
  expect(sql.match(/INSERT INTO assistance_providers/g)).toHaveLength(6);
  expect(sql.match(/INSERT INTO assistance_contacts/g)).toHaveLength(6);
  expect(sql.match(/ON CONFLICT DO NOTHING/g)).toHaveLength(12);
  expect(sql).not.toMatch(/\b(DELETE|UPDATE|DROP|TRUNCATE)\b/i);
  expect(sql.match(/'synthetic'/g).length).toBeGreaterThanOrEqual(6);
  expect(sql).not.toMatch(/@(?!example\.test)[a-z0-9.-]+\.[a-z]{2,}/i);
});

test('es determinista: dos generaciones producen el mismo SQL', () => {
  expect(render()).toBe(render());
});
