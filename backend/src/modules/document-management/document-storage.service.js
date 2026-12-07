const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const AppError = require('../../shared/errors/AppError');

const MAX_BYTES = 15 * 1024 * 1024;
const STORAGE_ROOT =
  process.env.DOCUMENT_STORAGE_PATH ||
  path.join(os.homedir(), 'AppData', 'Local', 'SegurIA', 'private-storage', process.env.APP_ENV || 'development');

function assertContained(key) {
  if (!/^[a-f0-9-]{36}\.pdf$/i.test(key)) throw new AppError(404, 'NOT_FOUND', 'Documento no encontrado');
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

async function inspectPdf(file) {
  validatePdfUpload(file);
  try {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const standardFontDataUrl = `${path.resolve(__dirname, '../../../node_modules/pdfjs-dist/standard_fonts')}/`;
    const task = pdfjs.getDocument({
      data: new Uint8Array(file.buffer),
      isEvalSupported: false,
      useSystemFonts: false,
      disableFontFace: true,
      stopAtErrors: true,
      standardFontDataUrl,
    });
    const pdf = await task.promise;
    if (pdf.numPages < 1 || pdf.numPages > 200) throw new Error('page_limit');
    let characterCount = 0;
    for (let pageNo = 1; pageNo <= pdf.numPages; pageNo += 1) {
      const page = await pdf.getPage(pageNo);
      const content = await page.getTextContent();
      characterCount += content.items.reduce(
        (count, item) => count + (typeof item.str === 'string' ? item.str.length : 0),
        0,
      );
      if (characterCount > 1_000_000) throw new Error('text_limit');
      page.cleanup();
    }
    await pdf.destroy();
    return { pageCount: pdf.numPages, characterCount, status: characterCount > 0 ? 'succeeded' : 'needs_review' };
  } catch (error) {
    if (error?.message === 'page_limit' || error?.message === 'text_limit')
      throw new AppError(400, 'PDF_LIMIT_EXCEEDED', 'El documento supera los límites permitidos');
    const wrapped = new AppError(400, 'INVALID_PDF_CONTENT', 'No se pudo validar el documento PDF');
    Object.defineProperty(wrapped, 'cause', { value: error, enumerable: false });
    throw wrapped;
  }
}

async function put(file) {
  if (['demo', 'production'].includes(process.env.APP_ENV)) {
    throw new AppError(503, 'DOCUMENT_STORAGE_UNAVAILABLE', 'La carga documental no está habilitada en este entorno');
  }
  const key = `${randomUUID()}.pdf`;
  const target = assertContained(key);
  try {
    await fs.mkdir(STORAGE_ROOT, { recursive: true, mode: 0o700 });
    const handle = await fs.open(target, 'wx', 0o600);
    try {
      await handle.writeFile(file.buffer);
    } finally {
      await handle.close();
    }
  } catch {
    await fs.rm(target).catch((error) => {
      if (error.code !== 'ENOENT') return undefined;
    });
    throw new AppError(503, 'DOCUMENT_STORAGE_UNAVAILABLE', 'El almacenamiento privado no está disponible');
  }
  return key;
}

async function remove(key) {
  try {
    await fs.rm(assertContained(key));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

async function read(key) {
  try {
    return await fs.readFile(assertContained(key));
  } catch {
    throw new AppError(404, 'NOT_FOUND', 'Documento no encontrado');
  }
}

module.exports = { MAX_BYTES, STORAGE_ROOT, inspectPdf, put, read, remove, validatePdfUpload };
