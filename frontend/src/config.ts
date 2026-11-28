// Único archivo que lee import.meta.env (doc FWD 04 §8).
// Toda variable VITE_* es pública: termina dentro del JavaScript del navegador.

function resolveApiBaseUrl(raw: string | undefined): string {
  const value = (raw ?? "").trim();

  // Vacía: rutas relativas (/api/...). En desarrollo las atiende el proxy de Vite.
  if (value === "") return "";

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(
      "VITE_API_URL no es una URL válida. Déjela vacía o use una URL http(s) absoluta.",
    );
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("VITE_API_URL debe usar http o https.");
  }
  // Las VITE_* terminan en el bundle público: nunca credenciales dentro de la URL.
  if (url.username || url.password) {
    throw new Error("VITE_API_URL no debe contener usuario ni contraseña.");
  }
  // Sin barra final, para concatenar rutas que empiezan con "/".
  return value.replace(/\/+$/, "");
}

export const API_BASE_URL = resolveApiBaseUrl(import.meta.env.VITE_API_URL);

// Tiempo máximo de espera de una petición a la API (ms).
export const API_TIMEOUT_MS = 10_000;
