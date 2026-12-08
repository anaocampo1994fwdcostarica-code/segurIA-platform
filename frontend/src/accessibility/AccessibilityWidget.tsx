import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import AccessibilityButton from "./AccessibilityButton";
import AccessibilityPanel from "./AccessibilityPanel";

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/**
 * Botón flotante + panel modal. Mientras el panel está abierto: el foco queda atrapado en él,
 * Escape lo cierra, el resto de la página es inerte y, al cerrar, el foco vuelve al botón.
 */
function AccessibilityWidget() {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    buttonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    panelRef.current?.focus();
    const root = rootRef.current;
    const siblings = root?.parentElement
      ? Array.from(root.parentElement.children).filter(
          (element) => element !== root && !element.hasAttribute("inert"),
        )
      : [];
    siblings.forEach((element) => element.setAttribute("inert", ""));
    return () =>
      siblings.forEach((element) => element.removeAttribute("inert"));
  }, [open]);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") {
      event.stopPropagation();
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
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === panelRef.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div ref={rootRef} className="a11y-widget" data-a11y-skip-read="">
      {open && (
        <div className="a11y-backdrop" aria-hidden="true" onClick={close} />
      )}
      <AccessibilityPanel
        id={panelId}
        open={open}
        onClose={close}
        onKeyDown={onKeyDown}
        panelRef={panelRef}
      />
      <AccessibilityButton
        open={open}
        controlsId={panelId}
        onToggle={() => (open ? close() : setOpen(true))}
        buttonRef={buttonRef}
      />
    </div>
  );
}

export default AccessibilityWidget;
