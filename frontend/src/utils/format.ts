// Formato visible de fechas e importes (Costa Rica). Solo para pantalla: nunca se usa para los
// valores de <input> ni para lo que se envía a la API.

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

interface DateTimeOptions {
  seconds?: boolean;
  /** Sin indicarla se usa la zona del dispositivo. */
  timeZone?: string;
}

/**
 * DD/MM/AAAA. Una fecha sin hora (`AAAA-MM-DD`) se reordena como texto, sin pasar por `Date`,
 * para que la zona horaria no la corra de día. Un valor ilegible se muestra tal cual.
 */
export function formatDate(
  value: string,
  { timeZone }: Pick<DateTimeOptions, "timeZone"> = {},
): string {
  const day = DATE_ONLY.exec(value);
  if (day) return `${day[3]}/${day[2]}/${day[1]}`;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone,
  }).format(date);
}

/** DD/MM/AAAA con hora. A una fecha sin hora no se le inventa una. */
export function formatDateTime(
  value: string,
  { seconds = false, timeZone }: DateTimeOptions = {},
): string {
  const date = new Date(value);
  if (DATE_ONLY.test(value) || Number.isNaN(date.getTime()))
    return formatDate(value);
  const time = new Intl.DateTimeFormat("es-CR", {
    hour: "numeric",
    minute: "2-digit",
    ...(seconds && { second: "2-digit" }),
    timeZone,
  }).format(date);
  return `${formatDate(value, { timeZone })} ${time}`;
}

/** `AAAA-MM-DD` del calendario local (valor de un <input type="date">). */
export function localIsoDate(date: Date = new Date()): string {
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Importe con su moneda (₡ para colones, USD para dólares). Recibe el texto decimal del backend
 * sin convertirlo a `number`, y conserva sus decimales (el gasto de IA usa hasta seis).
 * Nunca convierte ni suma monedas.
 */
export function formatMoney(
  value: string | number,
  currency: string | null | undefined,
): string {
  const text = String(value).trim();
  const code = currency && /^[A-Z]{3}$/.test(currency) ? currency : null;
  if (!/^-?\d+(\.\d+)?$/.test(text))
    return currency ? `${currency} ${text}` : text;
  const decimals = text.split(".")[1]?.length ?? 0;
  const digits = Math.min(6, Math.max(2, decimals));
  return new Intl.NumberFormat("es-CR", {
    ...(code && { style: "currency", currency: code }),
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(text as Intl.StringNumericLiteral);
}

/**
 * Une con espacio de no separación el símbolo y los grupos de miles, para que un monto no se
 * parta en dos líneas. Solo al mostrar: las citas que se comparan con el PDF no cambian.
 */
export const keepAmounts = (text: string): string =>
  text
    .replace(/(₡|CRC|US\$|USD) +(?=\d)/g, "$1\u00a0")
    .replace(/(\d) (?=\d{3}(?!\d))/g, "$1\u00a0");
