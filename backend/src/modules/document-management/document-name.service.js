// Saneamiento de nombres visibles de documentos y de la cabecera Content-Disposition.
// Un nombre elegido por la persona nunca llega crudo a una cabecera HTTP ni a un archivo.
const MAX_NAME = 120;
// Controles, formato (bidireccionales como U+202E, ancho cero), separadores de línea/párrafo y
// caracteres reservados de nombres de archivo.
const FORBIDDEN = /[\p{Cc}\p{Cf}\u2028\u2029"\\/:*?<>|]/gu;

/** Devuelve el nombre saneado (1..120) o null si no queda nada utilizable. */
function sanitizeName(value) {
  if (typeof value !== 'string') return null;
  const cleaned = value
    .normalize('NFC')
    .replace(FORBIDDEN, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
    .replace(/^[.\s]+/u, '')
    .slice(0, MAX_NAME)
    .trim();
  return cleaned.length ? cleaned : null;
}

const EXTENSIONS = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };
const rfc5987 = (text) =>
  encodeURIComponent(text).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);

/** Content-Disposition seguro: filename ASCII de respaldo y filename* UTF-8; nunca el nombre crudo. */
function contentDisposition(name, extension) {
  const ext = EXTENSIONS[extension] ?? (/^[a-z0-9]{2,4}$/i.test(extension ?? '') ? extension.toLowerCase() : 'pdf');
  const base = sanitizeName(name) ?? 'documento';
  const ascii =
    base
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^A-Za-z0-9 ._-]/g, '_')
      .trim() || 'documento';
  return `attachment; filename="${ascii}.${ext}"; filename*=UTF-8''${rfc5987(`${base}.${ext}`)}`;
}

module.exports = { MAX_NAME, contentDisposition, sanitizeName };
