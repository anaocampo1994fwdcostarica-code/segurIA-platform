// Destinos internos autorizados tras iniciar sesión. Evita redirecciones abiertas:
// solo rutas relativas del propio origen, sin esquema, host, barras dobles ni barras
// invertidas, y nunca las pantallas de autenticación (evita bucles).
// Tarea 1.6: /inicio lleva al portal del rol autenticado.
export const DEFAULT_AFTER_LOGIN = "/inicio";

const AUTH_PATHS = [
  "/iniciar-sesion",
  "/recuperar-contrasena",
  "/restablecer-contrasena",
  "/verificar-correo",
  "/registro",
];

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
  if (
    AUTH_PATHS.some(
      (p) => url.pathname === p || url.pathname.startsWith(`${p}/`),
    )
  )
    return fallback;
  return `${url.pathname}${url.search}`;
}
