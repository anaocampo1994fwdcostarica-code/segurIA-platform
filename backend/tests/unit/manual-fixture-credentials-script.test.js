const fs = require('node:fs');
const path = require('node:path');

const scriptPath = path.resolve(__dirname, '../../scripts/manual-fixture-credentials.ps1');
const scriptBytes = fs.readFileSync(scriptPath);
const script = scriptBytes.toString('utf8').replace(/^\uFEFF/, '');

describe('script de acceso a credenciales sintéticas manuales', () => {
  test('usa UTF-8 con BOM para Windows PowerShell 5.1 y conserva los mensajes en español', () => {
    expect(scriptBytes.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]));
    expect(script).toContain('Contraseña copiada localmente.');
    expect(script).toContain('tamaño esperado.');
  });

  test('show está limitado a cuentas sintéticas y a consola local sin redirección', () => {
    expect(script).toContain("[ValidateSet('store', 'exists', 'read', 'copy', 'show')]");
    expect(script).toContain('$allowedAddresses -notcontains $Address');
    expect(script).toContain("$Host.Name -ne 'ConsoleHost' -or [Console]::IsOutputRedirected");
    expect(script).toContain('[Console]::Out.WriteLine($password)');
  });

  test('limpia el portapapeles con la API de Windows y no entrega texto vacío a Set-Clipboard', () => {
    expect(script).toContain('private static extern bool EmptyClipboard();');
    expect(script).toContain('[SegurIACredentialManager]::ClearClipboard()');
    expect(script).not.toMatch(/Set-Clipboard\s+-Value\s+['"]\s*['"]/);
  });
});
