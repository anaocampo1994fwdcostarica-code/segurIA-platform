// Destinos internos autorizados tras iniciar sesión. Evita redirecciones abiertas:
// solo rutas relativas del propio origen, sin esquema, host, barras dobles ni barras
// invertidas, y nunca las pantallas de autenticación (evita bucles).
// Tarea 1.6: /inicio lleva al portal del rol autenticado.
import { matchRoutes } from "react-router-dom";

export const DEFAULT_AFTER_LOGIN = "/inicio";

const AUTH_PATHS = [
  "/iniciar-sesion",
  "/recuperar-contrasena",
  "/restablecer-contrasena",
  "/verificar-correo",
  "/registro",
];
// Se comparan como lo hace el router: "/Registro" o "/%72egistro" son la misma pantalla.
const AUTH_ROUTES = AUTH_PATHS.map((path) => ({ path: `${path}/*` }));

export function safeInternalPath(
  candidate: unknown,
  fallback: string = DEFAULT_AFTER_LOGIN,
): string {
  if (typeof candidate !== "string" || candidate.length > 512) return fallback;
  if (!candidate.startsWith("/") || candidate.startsWith("//")) return fallback;
  for (const char of candidate) {
    const code = char.codePointAt(0) ?? 0;
    if (char === "\\" || code <= 0x1f || code === 0x7f) return fallback;
  }
  let url: URL;
  try {
    url = new URL(candidate, "http://seguria.invalid");
  } catch {
    return fallback;
  }
  if (url.origin !== "http://seguria.invalid") return fallback;
  // La normalización de "." y ".." puede dejar un "//host" que no estaba al principio.
  if (url.pathname.startsWith("//")) return fallback;
  if (matchRoutes(AUTH_ROUTES, url.pathname)) return fallback;
  return `${url.pathname}${url.search}`;
}
