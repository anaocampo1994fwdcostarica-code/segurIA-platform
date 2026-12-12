const { contentDisposition, sanitizeName } = require('../../src/modules/document-library/sanitize-name');
const BIDI = String.fromCharCode(0x202e);
const ZERO = String.fromCharCode(0x200b);

describe('sanitizeName', () => {
  test('conserva un nombre normal y normaliza a NFC', () => {
    expect(sanitizeName('  Factura   de   enero ')).toBe('Factura de enero');
    expect(sanitizeName('Café')).toBe('Café');
  });

  test('quita controles, saltos de línea, bidi y caracteres reservados', () => {
    const cleaned = sanitizeName(`a\r\nSet-Cookie: x"\\/b${BIDI}exe${ZERO}<>|*?`);
    expect(cleaned).toBe('a Set-Cookie x b exe');
    expect(cleaned).not.toMatch(new RegExp(`[\\r\\n"\\\\/:*?<>|${BIDI}${ZERO}]`, 'u'));
  });

  test('quita puntos iniciales, limita a 120 y devuelve null si no queda nada', () => {
    expect(sanitizeName('...oculto')).toBe('oculto');
    expect(sanitizeName('x'.repeat(300))).toHaveLength(120);
    expect(sanitizeName(`${BIDI}\r\n///`)).toBeNull();
    expect(sanitizeName('   ')).toBeNull();
    expect(sanitizeName(null)).toBeNull();
    expect(sanitizeName(42)).toBeNull();
  });
});

describe('contentDisposition', () => {
  test('ASCII de respaldo y filename* UTF-8; nunca el nombre crudo', () => {
    const header = contentDisposition('Ñandú "informe"\r\nX: y', 'application/pdf');
    expect(header).toMatch(/^attachment; filename="[\x20-\x7e]+\.pdf"; filename\*=UTF-8''[A-Za-z0-9%._-]+$/);
    expect(header).not.toMatch(/[\r\n]/);
    expect(header).toContain('%C3%91and%C3%BA');
    expect(header.split('filename="')[1].split('"')[0]).not.toContain('"');
  });

  test('sin nombre usable usa «documento» y la extensión según el tipo', () => {
    expect(contentDisposition(BIDI, 'image/png')).toContain('filename="documento.png"');
    expect(contentDisposition('x', 'image/jpeg')).toContain('filename="x.jpg"');
  });
});
