// Destino tras iniciar sesión: la ruta pendiente si es segura y el rol puede verla; si no, el
// inicio del rol. Solo decide la navegación: RequireAuth y RequireRole siguen protegiendo.
import { matchRoutes } from "react-router-dom";
import { ROLE_ROUTES } from "../routes/roleRoutes";
import { roleHome } from "./roleHome";
import { safeInternalPath } from "./safeRedirect";

const GUARDED_ROUTES = Object.entries(ROLE_ROUTES).flatMap(([role, paths]) =>
  paths.map((path) => ({ path, handle: role })),
);

export function postLoginPath(
  candidate: unknown,
  role: string | null | undefined,
): string {
  const path = safeInternalPath(candidate);
  // matchRoutes compara como el router (mayúsculas, barra final, parámetros y codificación);
  // al navegar, el router además colapsa las barras repetidas.
  const match = matchRoutes(GUARDED_ROUTES, path.replace(/\/{2,}/g, "/"))?.[0];
  return match && match.route.handle !== role ? roleHome(role) : path;
}
