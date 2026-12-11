// Consulta periódica y acotada. Se pausa con la pestaña oculta; `tick` no debe rechazar.
import { useEffect, useRef, useState } from "react";

export const POLL_INTERVAL_MS = 4_000;

/** Devuelve `true` cuando se agotaron las `max` consultas sin que `active` cambiara. */
export function usePolling(
  tick: () => Promise<unknown>,
  active: boolean,
  max: number,
): boolean {
  const latest = useRef(tick);
  useEffect(() => {
    latest.current = tick;
  });
  const [exhausted, setExhausted] = useState<number | null>(null);

  useEffect(() => {
    if (!active) return;
    let count = 0;
    let running = false;
    let stopped = false;
    let timer: number | undefined;

    function schedule() {
      window.clearTimeout(timer);
      if (stopped || running || document.hidden || count >= max) return;
      timer = window.setTimeout(() => void run(), POLL_INTERVAL_MS);
    }
    async function run() {
      running = true;
      count += 1;
      await latest.current();
      running = false;
      if (stopped) return;
      if (count >= max) setExhausted(max);
      else schedule();
    }
    // Al ocultarse, `schedule` solo cancela; al volver, reprograma.
    document.addEventListener("visibilitychange", schedule);
    schedule();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
      setExhausted(null);
    };
  }, [active, max]);

  return active && exhausted === max;
}
