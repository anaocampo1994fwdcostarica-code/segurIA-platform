/** Límite técnico del backend: 15 MiB. En la interfaz se muestra como «15 MB». */
export const MAX_PDF_BYTES = 15 * 1024 * 1024;
export const MAX_PDF_LABEL = "15 MB";
export const MAX_PDF_TECHNICAL = "15 MiB (15 728 640 bytes)";

/** Tamaño legible en MB con coma decimal (p. ej. «0,08 MB»). */
export function formatFileSize(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb > 0 && mb < 0.01) return "Menos de 0,01 MB";
  return `${mb.toFixed(2).replace(".", ",")} MB`;
}

export function isPdfFile(file: Pick<File, "name" | "type">): boolean {
  return (
    file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")
  );
}

/** Validación local previa; el backend sigue siendo la autoridad. Devuelve el error o null. */
export function validatePdfFile(file: File): string | null {
  if (!isPdfFile(file)) return "Seleccione un archivo en formato PDF.";
  if (file.size === 0) return "El archivo está vacío. Seleccione otro PDF.";
  if (file.size > MAX_PDF_BYTES)
    return `El archivo pesa ${formatFileSize(file.size)} y supera el máximo de ${MAX_PDF_LABEL}.`;
  return null;
}
