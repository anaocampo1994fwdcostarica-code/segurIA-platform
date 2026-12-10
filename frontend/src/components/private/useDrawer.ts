// Panel desplegable del menú: abre con el foco dentro, lo mantiene atrapado, cierra con
// Escape, bloquea el desplazamiento del fondo y devuelve el foco al cerrar.
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";

const FOCUSABLE = "a[href], button:not([disabled])";

export function useDrawer(drawer: boolean) {
  const [requested, setOpen] = useState(false);
  const open = drawer && requested;
  const { pathname } = useLocation();
  const [lastPath, setLastPath] = useState(pathname);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  // Dónde dejar el foco una vez cerrado (el fondo deja de estar inerte tras el render).
  const returnTo = useRef<"menu" | "content" | null>(null);
  const wasOpen = useRef(false);

  const show = useCallback(() => setOpen(true), []);
  const close = useCallback(() => {
    returnTo.current = "menu";
    setOpen(false);
  }, []);
  /** Tras elegir un destino, el foco pasa al contenido. */
  const navigated = useCallback(() => {
    if (!open) return;
    returnTo.current = "content";
    setOpen(false);
  }, [open]);

  // Cambió la ruta sin pasar por el menú (botón Atrás o Adelante): se cierra.
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setOpen(false);
  }

  // Al pasar a escritorio se olvida la apertura: no reaparece al volver a estrechar.
  if (!drawer && requested) setOpen(false);

  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      return;
    }
    // Cerrado por la ruta: el foco no puede quedar en el panel oculto.
    const target =
      returnTo.current ?? (wasOpen.current && drawer ? "content" : null);
    if (target === "menu") menuButtonRef.current?.focus();
    else if (target === "content")
      document.getElementById("contenido")?.focus();
    returnTo.current = null;
    wasOpen.current = false;
  }, [open, drawer]);

  useEffect(() => {
    if (!open) return undefined;
    closeRef.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) return;
      const items = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE),
      );
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      const outside = !panelRef.current.contains(document.activeElement);
      if (event.shiftKey && (document.activeElement === first || outside)) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (document.activeElement === last || outside)
      ) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, close]);

  return {
    open,
    show,
    close,
    navigated,
    panelRef,
    closeRef,
    menuButtonRef,
  };
}
