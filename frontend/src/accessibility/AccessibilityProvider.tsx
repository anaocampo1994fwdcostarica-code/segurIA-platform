import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AccessibilityContext,
  type AccessibilityContextValue,
  type SpeechControls,
} from "./AccessibilityContext";
import { applyPreferences, clearAppliedPreferences } from "./applyPreferences";
import {
  SpeechReader,
  collectReadableText,
  isSpeechSupported,
  selectVoice,
  splitIntoChunks,
  type SpeechStatus,
} from "./speech";
import { clearPreferences, loadPreferences, savePreferences } from "./storage";
import { DEFAULT_PREFERENCES, type AccessibilityPreferences } from "./types";

function useSpeech(rate: AccessibilityPreferences["speechRate"]) {
  const supported = useMemo(() => isSpeechSupported(), []);
  const [status, setStatus] = useState<SpeechStatus>("idle");
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null);
  const readerRef = useRef<SpeechReader | null>(null);

  useEffect(() => {
    if (!supported) return undefined;
    const reader = new SpeechReader({ onStatusChange: setStatus });
    readerRef.current = reader;
    const synth = window.speechSynthesis;
    const updateVoice = () => {
      const selected = selectVoice(synth.getVoices());
      reader.setVoice(selected);
      setVoice(selected);
    };
    updateVoice();
    synth.addEventListener?.("voiceschanged", updateVoice);
    const stop = () => reader.stop();
    window.addEventListener("pagehide", stop);
    window.addEventListener("beforeunload", stop);
    return () => {
      synth.removeEventListener?.("voiceschanged", updateVoice);
      window.removeEventListener("pagehide", stop);
      window.removeEventListener("beforeunload", stop);
      reader.stop();
      readerRef.current = null;
    };
  }, [supported]);

  useEffect(() => {
    readerRef.current?.setRate(rate);
  }, [rate]);

  const play = useCallback(() => {
    const roots = Array.from(document.querySelectorAll("main, footer"));
    const chunks = collectReadableText(roots).flatMap((block) =>
      splitIntoChunks(block),
    );
    readerRef.current?.play(chunks);
  }, []);
  const pause = useCallback(() => readerRef.current?.pause(), []);
  const resume = useCallback(() => readerRef.current?.resume(), []);
  const stop = useCallback(() => readerRef.current?.stop(), []);

  const controls: SpeechControls = useMemo(
    () => ({
      supported,
      hasVoice: voice !== null,
      voiceLabel: voice ? `${voice.name} (${voice.lang})` : null,
      status,
      play,
      pause,
      resume,
      stop,
    }),
    [supported, voice, status, play, pause, resume, stop],
  );
  return controls;
}

/**
 * Carga las preferencias guardadas, las aplica a <html> como atributos data-a11y-*
 * y las limpia al desmontar. Reutilizable en cualquier área de la aplicación.
 */
export function AccessibilityProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] =
    useState<AccessibilityPreferences>(loadPreferences);
  const preferencesRef = useRef(preferences);
  const effectiveTheme = preferences.theme;

  useLayoutEffect(() => {
    applyPreferences(preferences, effectiveTheme);
  }, [preferences, effectiveTheme]);

  useLayoutEffect(() => {
    if (preferences.textSize === 100) return undefined;
    const refit = () => applyPreferences(preferences, effectiveTheme);
    window.addEventListener("resize", refit);
    return () => window.removeEventListener("resize", refit);
  }, [preferences, effectiveTheme]);

  useEffect(() => () => clearAppliedPreferences(), []);

  const speech = useSpeech(preferences.speechRate);
  const { stop: stopSpeech } = speech;

  const update = useCallback((changes: Partial<AccessibilityPreferences>) => {
    const next = { ...preferencesRef.current, ...changes };
    preferencesRef.current = next;
    setPreferences(next);
    savePreferences(next);
  }, []);

  const reset = useCallback(() => {
    stopSpeech();
    clearPreferences();
    const defaults = { ...DEFAULT_PREFERENCES };
    preferencesRef.current = defaults;
    setPreferences(defaults);
  }, [stopSpeech]);

  const value = useMemo<AccessibilityContextValue>(
    () => ({ preferences, effectiveTheme, update, reset, speech }),
    [preferences, effectiveTheme, update, reset, speech],
  );

  return (
    <AccessibilityContext.Provider value={value}>
      {children}
    </AccessibilityContext.Provider>
  );
}
