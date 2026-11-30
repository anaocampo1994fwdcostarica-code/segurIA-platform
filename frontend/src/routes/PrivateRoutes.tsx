// Guardián de rutas privadas.
// Todavía NO existe autenticación: toda ruta privada queda BLOQUEADA por defecto.
// Cuando exista la sesión real, aquí se verificarán sesión y rol.
// Esta protección es solo de experiencia de usuario: la autorización real
// siempre la decide el backend (doc FWD 04 §1, ADR 0008).
import type { Role } from "../types/roles";
import AccessRestrictedPage from "../pages/public/AccessRestrictedPage";

interface PrivateRoutesProps {
  /** Rol al que está destinado el portal (documentativo hasta que exista autenticación). */
  roles: readonly Role[];
}

function PrivateRoutes({ roles }: PrivateRoutesProps) {
  void roles;
  return <AccessRestrictedPage />;
}

export default PrivateRoutes;
