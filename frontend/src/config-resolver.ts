export function resolveApiBaseUrl(raw: string | undefined): string {
  const value = (raw ?? "").trim();
  if (value === "") return "";
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(
      "VITE_API_URL no es una URL válida. Déjela vacía o use una URL http(s) absoluta.",
    );
  }
  if (url.protocol !== "http:" && url.protocol !== "https:")
    throw new Error("VITE_API_URL debe usar http o https.");
  if (url.username || url.password)
    throw new Error("VITE_API_URL no debe contener usuario ni contraseña.");
  return value.replace(/\/+$/, "");
}
