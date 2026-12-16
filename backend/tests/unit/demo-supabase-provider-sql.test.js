// El SQL de proveedores de la demo es sintético, idempotente y verifica sus precondiciones.
const { CENTER, PROVIDERS, render } = require('../../scripts/demo-supabase/generar-sql-proveedores');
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
  expect(sql.match(/INSERT INTO assistance_providers/g)).toHaveLength(7);
  expect(sql.match(/INSERT INTO assistance_contacts/g)).toHaveLength(7);
  expect(sql.match(/ON CONFLICT DO NOTHING/g)).toHaveLength(14);
  expect(sql).not.toMatch(/\b(DELETE|UPDATE|DROP|TRUNCATE)\b/i);
  expect(sql.match(/'synthetic'/g).length).toBeGreaterThanOrEqual(7);
  expect(sql).not.toMatch(/@(?!example\.test)[a-z0-9.-]+\.[a-z]{2,}/i);
});

test('es determinista: dos generaciones producen el mismo SQL', () => {
  expect(render()).toBe(render());
});

describe('central de asistencia 24/7 ficticia', () => {
  test('su rol coincide con el que busca accident_howto y dice que es ficticia', () => {
    const { pickVerifiedContact } = (() => {
      try {
        return require('../../src/modules/insurance-intelligence/assistance-triage');
      } catch {
        return {};
      }
    })();
    expect(`${CENTER.contact.role} ${CENTER.contact.name}`).toMatch(/asistencia|emergencia|siniestro|reclam|cabina/i);
    expect(CENTER.name).toMatch(/ficticia/i);
    expect(CENTER.contact.name).toMatch(/ficticia/i);
    expect(CENTER.source).toMatch(/FICTICIO/);
    if (pickVerifiedContact)
      expect(
        pickVerifiedContact([
          {
            ...CENTER.contact,
            source: { name: CENTER.source, verifiedAt: '2026-12-15T12:00:00Z', updatedAt: '2026-12-15' },
          },
        ]),
      ).not.toBeNull();
  });

  test('el modo --solo=asistencia genera únicamente ese proveedor y su contacto', () => {
    const sql = render({ only: 'asistencia' });
    expect(sql.match(/INSERT INTO assistance_providers/g)).toHaveLength(1);
    expect(sql.match(/INSERT INTO assistance_contacts/g)).toHaveLength(1);
    expect(sql).toMatch(/Central de Asistencia SegurVida 24\/7 \(ficticia\)/);
    expect(sql).not.toMatch(/Consultorio Alborada|Farmacia Sendero/);
    expect(sql).toMatch(/RAISE EXCEPTION/);
  });
});
