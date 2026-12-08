// ADR 0029: el proveedor solo recibe texto cifrado y nada se da por borrado sin confirmación.
const { randomBytes } = require('node:crypto');

const remote = require('../../src/modules/document-management/supabase-storage');
const storage = require('../../src/modules/document-management/document-storage.service');

const NAME = '11111111-1111-4111-8111-111111111111.pdf';
const OTHER = '22222222-2222-4222-8222-222222222222.pdf';
const PDF = Buffer.from('%PDF-1.7 contenido sintético');
const previous = { ...process.env };
const response = (status, body) => ({
  ok: status < 300,
  status,
  json: async () => body,
  arrayBuffer: async () => body,
});

beforeEach(() => {
  Object.assign(process.env, {
    DOCUMENT_STORAGE_DRIVER: 'supabase',
    SUPABASE_STORAGE_URL: 'https://abcdefghijklmnopqrst.supabase.co',
    SUPABASE_STORAGE_SECRET_KEY: 'clave-sintetica-de-prueba',
    SUPABASE_STORAGE_BUCKET: 'documentos-demo',
    DOCUMENT_ENCRYPTION_KEY: randomBytes(32).toString('base64url'),
  });
});
afterAll(() => {
  process.env = previous;
});

test('sube cifrado, sin sobrescribir, y descifra al leer', async () => {
  const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(response(200, {}));
  await remote.put(NAME, PDF);
  const [url, options] = fetchMock.mock.calls[0];
  expect(url).toBe(`https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/documentos-demo/${NAME}`);
  expect(options.headers['x-upsert']).toBe('false');
  expect(options.body.includes(Buffer.from('sintético'))).toBe(false);
  expect(options.body.includes(Buffer.from('%PDF'))).toBe(false);
  fetchMock.mockResolvedValue(response(200, options.body));
  expect(await storage.read(NAME)).toEqual(PDF);
  // Un objeto no puede hacerse pasar por otro: el nombre está autenticado.
  jest.spyOn(console, 'error').mockImplementation(() => {});
  await expect(storage.read(OTHER)).rejects.toMatchObject({ code: 'DOCUMENT_STORAGE_UNAVAILABLE' });
});

test('solo un objeto inexistente es 404; una caída es 503 sin filtrar la credencial', async () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(response(400, { message: 'Object not found' }));
  await expect(storage.read(NAME)).rejects.toMatchObject({ status: 404 });
  fetchMock.mockResolvedValue(response(500, {}));
  await expect(storage.read(NAME)).rejects.toMatchObject({ status: 503 });
  expect(log.mock.calls.flat().join()).toContain('storage_500');
  expect(log.mock.calls.flat().join()).not.toMatch(/clave-sintetica|supabase\.co/);
});

test.each(['demo', 'production'])('en %s sin controlador remoto nada se da por borrado', async (appEnv) => {
  const before = process.env.APP_ENV;
  process.env.DOCUMENT_STORAGE_DRIVER = 'local';
  process.env.APP_ENV = appEnv;
  await expect(storage.remove(NAME)).rejects.toMatchObject({ status: 503 });
  process.env.APP_ENV = before;
});

test('borrar solo tolera «objeto inexistente»', async () => {
  const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(response(400, { message: 'Object not found' }));
  await expect(storage.remove(NAME)).resolves.toBeUndefined();
  fetchMock.mockResolvedValue(response(400, { message: 'Bucket not found' }));
  await expect(storage.remove(NAME)).rejects.toThrow('storage_400');
  fetchMock.mockRejectedValue(new Error('red'));
  await expect(storage.remove(NAME)).rejects.toThrow('red');
});

test('un fallo al subir responde 503 y limpia el posible objeto', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  const fetchMock = jest.spyOn(global, 'fetch').mockRejectedValueOnce(new Error('tiempo agotado'));
  fetchMock.mockResolvedValue(response(200, {}));
  await expect(storage.put({ buffer: PDF })).rejects.toMatchObject({ status: 503 });
  expect(fetchMock.mock.calls[1][1].method).toBe('DELETE');
});

test('rechaza claves que no sean identificadores propios', async () => {
  const fetchMock = jest.spyOn(global, 'fetch');
  await expect(storage.remove('../otro.pdf')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  expect(fetchMock).not.toHaveBeenCalled();
});

test.each([
  [response(200, { public: false }), null],
  [response(200, { public: true }), 'privado'],
  [response(404, {}), 'storage_404'],
])('el arranque exige un bucket privado accesible', async (reply, message) => {
  jest.spyOn(global, 'fetch').mockResolvedValue(reply);
  if (message) await expect(storage.verifyStorage()).rejects.toThrow(message);
  else await expect(storage.verifyStorage()).resolves.toBeUndefined();
});

test('sin el controlador remoto, demo sigue sin admitir cargas', async () => {
  process.env.DOCUMENT_STORAGE_DRIVER = 'local';
  process.env.APP_ENV = 'demo';
  await expect(storage.put({ buffer: PDF })).rejects.toMatchObject({
    status: 503,
    code: 'DOCUMENT_STORAGE_UNAVAILABLE',
  });
  await expect(storage.verifyStorage()).resolves.toBeUndefined();
});
