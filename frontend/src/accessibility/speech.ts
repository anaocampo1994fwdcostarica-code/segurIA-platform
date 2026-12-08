// Servicio de lectura en voz alta basado en la API nativa SpeechSynthesis.
// Es una ayuda de lectura: no sustituye a un lector de pantalla (NVDA, VoiceOver, TalkBack).
// No envía texto a ningún servidor: solo usa voces locales (localService === true).

export type SpeechStatus = "idle" | "playing" | "paused";

/** Prioridad de idioma de las voces: es-CR, luego es-419 y es-MX, luego cualquier es-*. */
const PREFERRED_LANGS = ["es-cr", "es-419", "es-mx"] as const;

const SKIP_TAGS = new Set([
  "script",
  "style",
  "noscript",
  "template",
  "svg",
  "canvas",
  "iframe",
  "object",
  "video",
  "audio",
  "form",
  "input",
  "textarea",
  "select",
  "option",
]);

const BLOCK_TAGS = new Set([
  "address",
  "article",
  "aside",
  "blockquote",
  "br",
  "button",
  "dd",
  "div",
  "dl",
  "dt",
  "fieldset",
  "figcaption",
  "figure",
  "footer",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hr",
  "li",
  "main",
  "nav",
  "ol",
  "p",
  "pre",
  "section",
  "summary",
  "table",
  "td",
  "th",
  "tr",
  "ul",
]);

/** Atributo para excluir un elemento de la lectura (p. ej. controles que son ruido). */
export const SKIP_READING_ATTRIBUTE = "data-a11y-skip-read";

export function isSpeechSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof window.speechSynthesis?.speak === "function" &&
    typeof window.SpeechSynthesisUtterance === "function"
  );
}

function normalizeLang(lang: string): string {
  return lang.replace("_", "-").toLowerCase();
}

/** Elige la mejor voz local en español; devuelve null si no hay ninguna (no se usan voces remotas). */
export function selectVoice(
  voices: readonly SpeechSynthesisVoice[],
): SpeechSynthesisVoice | null {
  const local = voices.filter(
    (voice) =>
      voice.localService === true && normalizeLang(voice.lang).startsWith("es"),
  );
  for (const lang of PREFERRED_LANGS) {
    const match = local.find((voice) => normalizeLang(voice.lang) === lang);
    if (match) return match;
  }
  return local[0] ?? null;
}

// No se evalúa `inert`: el propio panel lo aplica al contenido mientras está abierto.
function isHidden(element: Element): boolean {
  if (
    element.hasAttribute("hidden") ||
    element.getAttribute("aria-hidden") === "true" ||
    element.hasAttribute(SKIP_READING_ATTRIBUTE)
  ) {
    return true;
  }
  try {
    const style = window.getComputedStyle(element);
    return style.display === "none" || style.visibility === "hidden";
  } catch {
    return false;
  }
}

function cleanText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/**
 * Extrae el texto legible en orden de documento, un elemento de bloque por entrada.
 * Excluye lo oculto, decorativo, formularios y campos (contraseñas incluidas),
 * el propio widget (`exclude`) y el texto duplicado.
 */
export function collectReadableText(
  roots: readonly Element[],
  exclude: Element | null = null,
): string[] {
  const blocks: string[] = [];
  const seen = new Set<string>();
  let current = "";

  const flush = () => {
    const text = cleanText(current);
    current = "";
    if (!/[\p{L}\p{N}]/u.test(text)) return;
    const key = text.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    blocks.push(text);
  };

  const visit = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      current += node.textContent ?? "";
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node as Element;
    const tag = element.tagName.toLowerCase();
    if (element === exclude || SKIP_TAGS.has(tag) || isHidden(element)) return;
    if (tag === "img") {
      const alt = cleanText(element.getAttribute("alt") ?? "");
      if (alt) {
        flush();
        current = alt;
        flush();
      }
      return;
    }
    const block = BLOCK_TAGS.has(tag);
    if (block) flush();
    element.childNodes.forEach(visit);
    if (block) flush();
  };

  roots.forEach(visit);
  flush();
  return blocks;
}

/** Trocea el texto en frases agrupadas (≤ max caracteres) para evitar cortes en textos largos. */
export function splitIntoChunks(text: string, max = 180): string[] {
  const sentences = text.match(/[^.!?…]+[.!?…]*/g) ?? [text];
  const chunks: string[] = [];
  let current = "";
  const push = (piece: string) => {
    const value = piece.trim();
    if (!value) return;
    if (current && current.length + value.length + 1 > max) {
      chunks.push(current);
      current = "";
    }
    current = current ? `${current} ${value}` : value;
  };
  for (const sentence of sentences) {
    const value = sentence.trim();
    if (value.length <= max) {
      push(value);
      continue;
    }
    // Frase demasiado larga: se divide por palabras.
    for (const word of value.split(" ")) {
      if (current && current.length + word.length + 1 > max) {
        chunks.push(current);
        current = "";
      }
      current = current ? `${current} ${word}` : word;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export interface SpeechReaderOptions {
  onStatusChange: (status: SpeechStatus) => void;
}

/** Reproduce una cola de fragmentos de uno en uno (reproducir, pausar, continuar, detener). */
export class SpeechReader {
  private queue: string[] = [];
  private index = 0;
  private token = 0;
  private rate = 1;
  private voice: SpeechSynthesisVoice | null = null;
  private status: SpeechStatus = "idle";

  private readonly options: SpeechReaderOptions;

  constructor(options: SpeechReaderOptions) {
    this.options = options;
  }

  getStatus(): SpeechStatus {
    return this.status;
  }

  setRate(rate: number): void {
    this.rate = rate;
  }

  setVoice(voice: SpeechSynthesisVoice | null): void {
    this.voice = voice;
  }

  play(chunks: readonly string[]): void {
    this.cancelSpeech();
    if (!isSpeechSupported() || !this.voice || chunks.length === 0) {
      this.setStatus("idle");
      return;
    }
    this.queue = [...chunks];
    this.index = 0;
    this.setStatus("playing");
    this.speakCurrent();
  }

  pause(): void {
    if (this.status !== "playing") return;
    window.speechSynthesis.pause();
    this.setStatus("paused");
  }

  resume(): void {
    if (this.status !== "paused") return;
    window.speechSynthesis.resume();
    this.setStatus("playing");
  }

  stop(): void {
    this.cancelSpeech();
    this.setStatus("idle");
  }

  private cancelSpeech(): void {
    this.token += 1;
    this.queue = [];
    if (!isSpeechSupported()) return;
    const synth = window.speechSynthesis;
    synth.cancel();
    // cancel() no limpia el estado "pausado" del motor: sin esto, Reiniciar tras Pausar
    // dejaría el nuevo texto en cola sin sonar (la interfaz diría "en curso").
    if (synth.paused) synth.resume();
  }

  private speakCurrent(): void {
    const text = this.queue[this.index];
    if (text === undefined) {
      this.setStatus("idle");
      return;
    }
    const token = this.token;
    const utterance = new window.SpeechSynthesisUtterance(text);
    if (this.voice) {
      utterance.voice = this.voice;
      utterance.lang = this.voice.lang;
    }
    utterance.rate = this.rate;
    utterance.onend = () => {
      if (token !== this.token) return;
      this.index += 1;
      this.speakCurrent();
    };
    utterance.onerror = () => {
      if (token !== this.token) return;
      this.cancelSpeech();
      this.setStatus("idle");
    };
    window.speechSynthesis.speak(utterance);
  }

  private setStatus(status: SpeechStatus): void {
    if (this.status === status) return;
    this.status = status;
    this.options.onStatusChange(status);
  }
}
