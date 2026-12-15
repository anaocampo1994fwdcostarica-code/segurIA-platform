// Único archivo que lee import.meta.env (doc FWD 04 §8).
// Toda variable VITE_* es pública: termina dentro del JavaScript del navegador.
import { resolveApiBaseUrl } from "./config-resolver";

export { resolveApiBaseUrl } from "./config-resolver";

export const API_BASE_URL = resolveApiBaseUrl(import.meta.env.VITE_API_URL);

// Tiempo máximo de espera de una petición a la API (ms).
export const API_TIMEOUT_MS = 10_000;

// Ruta base pública de la aplicación (Vite `base`); los recursos estáticos, como los de PDF.js, cuelgan de ella.
export const PUBLIC_BASE_URL = import.meta.env.BASE_URL;
