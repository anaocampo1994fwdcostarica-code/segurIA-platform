import { ApiError } from "../../services/api";
import { describeApiError } from "../../services/apiErrors";
import type { ClaimTracking } from "../../services/claimsService";
import type {
  LibraryClaimRef,
  LibraryDocument,
} from "../../types/documentLibrary";

export const MAX_FILE_BYTES = 15 * 1024 * 1024;
export const MAX_FILE_LABEL = "15 MB";
const EXTENSIONS = ["pdf", "jpg", "jpeg", "png"];
const MIME = new Set(["application/pdf", "image/jpeg", "image/png"]);

/** Tamaño legible con coma decimal: «1,2 MB», «340 KB». */
export function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("es-CR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export const isImage = (mimeType: string) => mimeType.startsWith("image/");

export function typeLabel(mimeType: string): string {
  if (mimeType === "application/pdf") return "PDF";
  if (mimeType === "image/png") return "PNG";
  return "JPG";
}

/** Páginas conocidas: las imágenes siempre tienen una; un PDF sin dato aún no. */
export function knownPageCount(doc: LibraryDocument): number | null {
  if (isImage(doc.mimeType)) return 1;
  return doc.pageCount && doc.pageCount > 0 ? doc.pageCount : null;
}

export function documentName(doc: LibraryDocument): string {
  return doc.displayName?.trim() || doc.filename;
}

export function documentMeta(doc: LibraryDocument): string {
  const pages = knownPageCount(doc);
  const parts = [typeLabel(doc.mimeType)];
  if (pages !== null)
    parts.push(`${pages} ${pages === 1 ? "página" : "páginas"}`);
  parts.push(formatSize(doc.sizeBytes));
  return parts.join(" · ");
}

export function claimRefLabel(claim: LibraryClaimRef): string {
  return claim.reference
    ? `${claim.reference} – ${claim.careLabel}`
    : claim.careLabel;
}

export const isConsolidatedDoc = (doc: LibraryDocument) =>
  doc.isConsolidated || doc.docCategory === "consolidado";

export function versionLabel(doc: LibraryDocument): string | null {
  return typeof doc.versionNumber === "number"
    ? `Versión ${doc.versionNumber}`
    : null;
}

export function claimLabel(claim: ClaimTracking): string {
  return `${claim.trackingNumber ?? claim.title} – ${claim.careLabel}`;
}

export function fileMime(file: File): string {
  if (MIME.has(file.type)) return file.type;
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (extension === "pdf") return "application/pdf";
  if (extension === "png") return "image/png";
  return "image/jpeg";
}

/** Validación local previa; el servidor valida igual. Devuelve el motivo o null. */
export function validateLibraryFile(file: File): string | null {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!MIME.has(file.type) && !EXTENSIONS.includes(extension))
    return "Formato no permitido. Use PDF, JPG, JPEG o PNG.";
  if (file.size === 0) return "El archivo está vacío.";
  if (file.size > MAX_FILE_BYTES)
    return `El archivo pesa ${formatSize(file.size)} y supera el máximo de ${MAX_FILE_LABEL}.`;
  return null;
}

export function nameFromFile(file: File): string {
  return file.name.replace(/\.[^.]+$/, "").slice(0, 120);
}

const MESSAGES: Record<string, string> = {
  FILE_TOO_LARGE: `El archivo supera el máximo de ${MAX_FILE_LABEL}.`,
  UNSUPPORTED_DOCUMENT_TYPE: "Formato no permitido. Use PDF, JPG, JPEG o PNG.",
  INVALID_PDF_CONTENT:
    "El PDF está dañado, protegido con contraseña o incompleto. Pruebe con otra copia.",
  INVALID_IMAGE_CONTENT:
    "La imagen está dañada o no es un JPG/PNG válido. Pruebe con otra copia.",
  LIBRARY_FULL:
    "Su biblioteca está llena. Elimine documentos que ya no necesite e inténtelo de nuevo.",
  DOCUMENT_IN_USE:
    "Este documento está en uso en un reembolso y no se puede eliminar. Retírelo del reembolso primero.",
  EXPEDIENT_TOO_LARGE:
    "El PDF unificado supera 15 MB. Excluya páginas o retire documentos.",
  INVALID_EXPEDIENT_SOURCE:
    "No se pudo procesar uno de los documentos seleccionados.",
  INVALID_PDF_SIGNATURE:
    "El archivo no parece ser un PDF real. Verifique que no esté dañado.",
  INVALID_UPLOAD:
    "No recibimos un archivo válido. Use PDF, JPG, JPEG o PNG de hasta 15 MB.",
  INVALID_DOCUMENT:
    "No recibimos un archivo válido. Use PDF, JPG, JPEG o PNG de hasta 15 MB.",
  PDF_LIMIT_EXCEEDED:
    "El PDF supera los límites de lectura (200 páginas). Divídalo e inténtelo de nuevo.",
  INVALID_EXPEDIENT_MANIFEST:
    "No se pudo preparar el PDF unificado con esa selección de páginas. Revise el orden y las páginas incluidas.",
  DOCUMENT_STORAGE_UNAVAILABLE:
    "No pudimos guardar el documento en el almacenamiento privado. Inténtelo de nuevo.",
  NOT_FOUND:
    "No encontramos el documento o el reembolso; es posible que ya no exista.",
};

/** Mensaje seguro en español; nunca se muestra el texto crudo del servidor. */
export function describeLibraryError(error: unknown, fallback: string) {
  if (error instanceof ApiError && error.kind === "http") {
    if (error.code && Object.hasOwn(MESSAGES, error.code))
      return MESSAGES[error.code] as string;
    if (error.status === 413) return MESSAGES.FILE_TOO_LARGE as string;
    if (error.status === 429)
      return "Demasiadas cargas seguidas. Espere un momento e inténtelo de nuevo.";
    if (error.status === 401)
      return "Su sesión venció. Vuelva a intentarlo; si se le pide, inicie sesión de nuevo.";
  }
  if (error instanceof ApiError && error.kind === "timeout")
    return "La operación tardó demasiado. Compruebe su conexión e inténtelo de nuevo.";
  return describeApiError(error, fallback);
}

export const isOutdatedServer = (error: unknown) =>
  error instanceof ApiError && error.kind === "http" && error.status === 404;

/** Descarga un Blob en el equipo; la URL temporal se revoca de inmediato. */
export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function pdfFilename(name: string): string {
  const base = name.replace(/\.pdf$/i, "").replace(/[\\/:*?"<>|]+/g, "-");
  return `${base || "documento"}.pdf`;
}
