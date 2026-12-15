// Indicio local, NO sensible, de que en este navegador se inició una sesión. Solo decide si
// una página pública intenta restaurarla (así una visita anónima no consume el límite de
// GET /api/auth/csrf). No guarda tokens ni datos personales y no autoriza nada: las rutas
// privadas restauran y el backend autoriza igual que siempre.
export const SESSION_HINT_KEY = "seguria:session-hint";

export function readSessionHint(): boolean {
  try {
    return window.localStorage.getItem(SESSION_HINT_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeSessionHint(active: boolean): void {
  try {
    if (active) window.localStorage.setItem(SESSION_HINT_KEY, "1");
    else window.localStorage.removeItem(SESSION_HINT_KEY);
  } catch {
    /* sin almacenamiento, las páginas públicas se muestran como visitante */
  }
}
