const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const AppError = require('../../shared/errors/AppError');
const remote = require('./supabase-storage');
const { inspectImage } = require('./image-metadata');

const MAX_BYTES = 15 * 1024 * 1024;
const STORAGE_ROOT =
  process.env.DOCUMENT_STORAGE_PATH ||
  path.join(os.homedir(), 'AppData', 'Local', 'SegurIA', 'private-storage', process.env.APP_ENV || 'development');

// ADR 0029: env.js solo admite 'supabase' en demo y con su configuración completa.
const usesRemote = () => process.env.DOCUMENT_STORAGE_DRIVER === 'supabase';
const unavailableStorage = () =>
  new AppError(503, 'DOCUMENT_STORAGE_UNAVAILABLE', 'El almacenamiento privado no está disponible');

// Solo el código técnico: nunca la clave del objeto, la URL ni la credencial.
function reportStorage(operation, error) {
  const code = /^[a-z0-9_]{1,40}$/.test(error?.message ?? '') ? error.message : (error?.name ?? 'Error');
  // eslint-disable-next-line no-console
  console.error(`Almacenamiento privado, fallo de ${operation}: ${code}`);
}

function assertContained(key) {
  if (!/^[a-f0-9-]{36}\.(pdf|jpg|jpeg|png)$/i.test(key))
    throw new AppError(404, 'NOT_FOUND', 'Documento no encontrado');
  const root = path.resolve(STORAGE_ROOT);
  const target = path.resolve(root, key);
  if (path.dirname(target) !== root) throw new AppError(404, 'NOT_FOUND', 'Documento no encontrado');
  return target;
}

function validatePdfUpload(file) {
  if (
    !file ||
    !Buffer.isBuffer(file.buffer) ||
    file.size < 8 ||
    file.size > MAX_BYTES ||
    file.mimetype !== 'application/pdf'
  ) {
    throw new AppError(400, 'INVALID_PDF_UPLOAD', 'Seleccione un archivo PDF de hasta 15 MB');
  }
  // PDF header may legally follow a short binary preamble; inspect first 1024 bytes.
  if (!file.buffer.subarray(0, 1024).includes(Buffer.from('%PDF-')))
    throw new AppError(400, 'INVALID_PDF_SIGNATURE', 'El archivo no tiene una estructura PDF válida');
  return { size: file.size, sha256: createHash('sha256').update(file.buffer).digest('hex') };
}

// Texto por página para la lectura con IA. No se persiste (ADR 0021).
async function readPages(buffer) {
  let task;
  try {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const standardFontDataUrl = `${path.resolve(__dirname, '../../../node_modules/pdfjs-dist/standard_fonts')}/`;
    task = pdfjs.getDocument({
      data: new Uint8Array(buffer),
      isEvalSupported: false,
      useSystemFonts: false,
      disableFontFace: true,
      stopAtErrors: true,
      standardFontDataUrl,
    });
    const pdf = await task.promise;
    if (pdf.numPages < 1 || pdf.numPages > 200) throw new Error('page_limit');
    const pages = [];
    let characterCount = 0;
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      let text = '';
      for (const item of content.items) {
        if (typeof item.str !== 'string') continue;
        characterCount += item.str.length;
        text += item.str + (item.hasEOL ? '\n' : '');
      }
      if (characterCount > 1_000_000) throw new Error('text_limit');
      pages.push({ pageNumber, text: text.trim() });
      page.cleanup();
    }
    return { pages, characterCount };
  } catch (error) {
    if (error?.message === 'page_limit' || error?.message === 'text_limit')
      throw new AppError(400, 'PDF_LIMIT_EXCEEDED', 'El documento supera los límites permitidos');
    const wrapped = new AppError(400, 'INVALID_PDF_CONTENT', 'No se pudo validar el documento PDF');
    Object.defineProperty(wrapped, 'cause', { value: error, enumerable: false });
    throw wrapped;
  } finally {
    // pdfjs-dist 6: la destrucción es de la tarea de carga, no del documento.
    await Promise.resolve(task?.destroy()).catch(() => {});
  }
}

async function inspectPdf(file) {
  validatePdfUpload(file);
  const { pages, characterCount } = await readPages(file.buffer);
  return { pageCount: pages.length, characterCount, status: characterCount > 0 ? 'succeeded' : 'needs_review' };
}

async function put(file) {
  const mimeType = file.mimetype ?? 'application/pdf';
  const extension = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' }[mimeType];
  if (!extension) throw new AppError(400, 'UNSUPPORTED_DOCUMENT_TYPE', 'El formato del documento no está permitido');
  if (usesRemote()) {
    const name = `${randomUUID()}.${extension}`;
    try {
      await remote.put(name, file.buffer);
    } catch (error) {
      reportStorage('subida', error);
      // El proveedor pudo guardar el objeto aunque la respuesta se perdiera: se intenta limpiar.
      await remote.remove(name).catch((cleanup) => reportStorage('limpieza', cleanup));
      throw unavailableStorage();
    }
    return name;
  }
  if (['demo', 'production'].includes(process.env.APP_ENV)) {
    throw new AppError(503, 'DOCUMENT_STORAGE_UNAVAILABLE', 'La carga documental no está habilitada en este entorno');
  }
  const key = `${randomUUID()}.${extension}`;
  const target = assertContained(key);
  try {
    await fs.mkdir(STORAGE_ROOT, { recursive: true, mode: 0o700 });
    const handle = await fs.open(target, 'wx', 0o600);
    try {
      await handle.writeFile(file.buffer);
    } finally {
      await handle.close();
    }
  } catch (error) {
    await fs.rm(target).catch(() => {});
    // Solo el código del sistema operativo (EPERM, EACCES, ENOSPC...): nunca la ruta ni el contenido.
    reportStorage('escritura local', { message: String(error?.code ?? '').toLowerCase(), name: error?.name });
    throw unavailableStorage();
  }
  return key;
}

/** Valida PDF o imagen por MIME, firma y dimensiones sin decodificar a píxeles en memoria. */
function validateClaimUpload(file) {
  if (!file || !Buffer.isBuffer(file.buffer) || file.size < 8 || file.size > MAX_BYTES)
    throw new AppError(400, 'INVALID_DOCUMENT_UPLOAD', 'Cada archivo debe pesar hasta 15 MB');
  if (file.mimetype === 'application/pdf') {
    const result = validatePdfUpload(file);
    return { ...result, mimeType: file.mimetype, extension: 'pdf', image: null };
  }
  if (!['image/jpeg', 'image/png'].includes(file.mimetype))
    throw new AppError(400, 'UNSUPPORTED_DOCUMENT_TYPE', 'Use PDF, JPG, JPEG o PNG');
  const image = inspectImage(file.buffer, file.mimetype);
  return {
    size: file.size,
    sha256: createHash('sha256').update(file.buffer).digest('hex'),
    mimeType: file.mimetype,
    extension: file.mimetype === 'image/png' ? 'png' : 'jpg',
    image,
  };
}

async function remove(key) {
  if (usesRemote()) {
    assertContained(key);
    return remote.remove(key);
  }
  // Allí 'local' nunca creó archivos: dar por borrado dejaría objetos remotos huérfanos.
  if (['demo', 'production'].includes(process.env.APP_ENV)) throw unavailableStorage();
  try {
    await fs.rm(assertContained(key));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

async function read(key) {
  if (usesRemote()) {
    assertContained(key);
    try {
      return await remote.read(key);
    } catch (error) {
      if (error.notFound) throw new AppError(404, 'NOT_FOUND', 'Documento no encontrado');
      reportStorage('lectura', error);
      throw unavailableStorage();
    }
  }
  try {
    return await fs.readFile(assertContained(key));
  } catch {
    throw new AppError(404, 'NOT_FOUND', 'Documento no encontrado');
  }
}

/** Comprobación de arranque: sin bucket privado verificado el proceso no abre el puerto. */
const verifyStorage = async () => {
  if (usesRemote()) return remote.assertPrivateBucket();
  if (['demo', 'production'].includes(process.env.APP_ENV)) return undefined;
  // Almacenamiento local: el proceso debe poder escribir con SU identidad de sistema operativo. Si no
  // puede (p. ej. lo lanzó otra cuenta sin permiso sobre la carpeta), falla al arrancar con un motivo claro
  // en lugar de responder 503 en cada carga. No se amplían permisos ni se relaja el cifrado.
  const probe = path.join(STORAGE_ROOT, `.probe-${randomUUID()}`);
  try {
    await fs.mkdir(STORAGE_ROOT, { recursive: true, mode: 0o700 });
    await fs.writeFile(probe, 'ok', { flag: 'wx', mode: 0o600 });
    await fs.rm(probe);
  } catch (error) {
    throw new Error(
      `El almacenamiento privado local no es escribible para este proceso (${error?.code ?? 'error'}). ` +
        'Inicie el backend con la cuenta propietaria de la carpeta configurada.',
    );
  }
  return undefined;
};

module.exports = {
  verifyStorage,
  MAX_BYTES,
  STORAGE_ROOT,
  inspectPdf,
  inspectClaimImage: inspectImage,
  put,
  read,
  readPages,
  remove,
  validatePdfUpload,
  validateClaimUpload,
};
