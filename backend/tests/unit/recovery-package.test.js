// RNF-14: el paquete cifrado detecta clave errónea, alteraciones y nombres peligrosos. Sin DPAPI.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { readPackage, writePackage } = require('../../scripts/recovery-package');

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'seguria-package-test-'));
const entries = [
  { name: 'base.dump', data: Buffer.from('contenido sintético de la base') },
  { name: 'storage/a.pdf', data: Buffer.from('%PDF ficticio') },
];

test('cifra y recupera el contenido sin dejarlo en claro en el paquete', () => {
  const root = temp();
  const key = crypto.randomBytes(32);
  const dir = path.join(root, 'paquete');
  writePackage(dir, entries, key);
  for (const file of fs.readdirSync(dir)) {
    expect(fs.readFileSync(path.join(dir, file)).includes('sintético')).toBe(false);
  }
  readPackage(dir, key, path.join(root, 'salida'));
  for (const { name, data } of entries) expect(fs.readFileSync(path.join(root, 'salida', name))).toEqual(data);
  fs.rmSync(root, { recursive: true, force: true });
});

test('rechaza otra clave, un archivo alterado o intercambiado y los saltos de ruta', () => {
  const root = temp();
  const key = crypto.randomBytes(32);
  const dir = path.join(root, 'paquete');
  writePackage(dir, entries, key);
  const out = path.join(root, 'salida');
  expect(() => readPackage(dir, crypto.randomBytes(32), out)).toThrow();
  fs.copyFileSync(path.join(dir, '1.enc'), path.join(dir, '0.enc'));
  expect(() => readPackage(dir, key, out)).toThrow();
  for (const name of ['../fuera', 'a/../b', '/absoluta', 'a/b/c']) {
    expect(() => writePackage(path.join(root, crypto.randomUUID()), [{ name, data: Buffer.from('x') }], key)).toThrow(
      /no admitido/,
    );
  }
  fs.rmSync(root, { recursive: true, force: true });
});
