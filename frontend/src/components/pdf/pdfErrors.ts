import { ApiError } from "../../services/api";
import { PdfEngineError } from "./pdfEngine";

/** Mensaje seguro y comprensible para fallos al abrir un PDF; nunca texto crudo del servidor. */
export function describePdfError(error: unknown): string {
  if (error instanceof PdfEngineError) {
    if (error.reason === "password")
      return "Este PDF está protegido con contraseña y no se puede mostrar aquí. Puede descargarlo para abrirlo en otra aplicación.";
    if (error.reason === "invalid")
      return "El archivo PDF está dañado o no tiene un formato válido, por lo que no se puede mostrar.";
    return "No pudimos mostrar este PDF. Inténtelo de nuevo; si persiste, descárguelo.";
  }
  if (error instanceof ApiError) {
    if (error.kind === "network")
      return "No pudimos conectar con el servicio. Revise su conexión e intente nuevamente.";
    if (error.kind === "timeout")
      return "El servidor tardó demasiado en responder. Intente nuevamente.";
    if (error.status === 401)
      return "Su sesión expiró. Inicie sesión de nuevo para ver el documento.";
    if (error.status === 403 || error.status === 404)
      return "No tiene permiso para ver este documento o ya no está disponible.";
    if (error.status === 503)
      return "El almacenamiento privado no está disponible por el momento. Intente nuevamente en unos minutos.";
  }
  return "No pudimos abrir el documento. Intente nuevamente.";
}
