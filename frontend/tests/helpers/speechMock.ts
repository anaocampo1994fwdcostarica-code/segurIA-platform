// Simulación mínima de SpeechSynthesis para jsdom (que no la implementa).
export class FakeUtterance {
  text: string;
  rate = 1;
  lang = "";
  voice: SpeechSynthesisVoice | null = null;
  onend: ((event: SpeechSynthesisEvent) => void) | null = null;
  onerror: ((event: SpeechSynthesisErrorEvent) => void) | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

export function makeVoice(
  name: string,
  lang: string,
  localService = true,
): SpeechSynthesisVoice {
  return {
    name,
    lang,
    localService,
    default: false,
    voiceURI: name,
  } as SpeechSynthesisVoice;
}

export function installSpeechMock(initialVoices: SpeechSynthesisVoice[]) {
  let voices = initialVoices;
  const spoken: FakeUtterance[] = [];
  const listeners = new Set<() => void>();
  const synth = {
    speak: jest.fn((utterance: FakeUtterance) => {
      spoken.push(utterance);
    }),
    paused: false,
    cancel: jest.fn(),
    pause: jest.fn(() => {
      synth.paused = true;
    }),
    resume: jest.fn(() => {
      synth.paused = false;
    }),
    getVoices: () => voices,
    addEventListener: (_type: string, listener: () => void) =>
      listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) =>
      listeners.delete(listener),
  };
  Object.defineProperty(window, "speechSynthesis", {
    configurable: true,
    value: synth,
  });
  Object.defineProperty(window, "SpeechSynthesisUtterance", {
    configurable: true,
    value: FakeUtterance,
  });
  return {
    synth,
    spoken,
    listenerCount: () => listeners.size,
    setVoices(next: SpeechSynthesisVoice[]) {
      voices = next;
      listeners.forEach((listener) => listener());
    },
    finishCurrent() {
      spoken[spoken.length - 1]?.onend?.({} as SpeechSynthesisEvent);
    },
    failCurrent() {
      spoken[spoken.length - 1]?.onerror?.({} as SpeechSynthesisErrorEvent);
    },
    restore() {
      Reflect.deleteProperty(window, "speechSynthesis");
      Reflect.deleteProperty(window, "SpeechSynthesisUtterance");
    },
  };
}
