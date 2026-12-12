import { useEffect, useId, useRef, type ReactNode } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Ventana modal accesible: Escape cierra, el foco queda dentro y vuelve al botón que la abrió. */
export default function ClaimDialog({
  title,
  description,
  onClose,
  children,
  wide = false,
  locked = false,
}: {
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  /** Con una escritura en curso no se puede cerrar: evita reintentos que duplican un pago. */
  locked?: boolean;
}) {
  const titleId = useId();
  const descriptionId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  const isLocked = useRef(locked);
  useEffect(() => {
    close.current = onClose;
    isLocked.current = locked;
  });
  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    const first = panel.current?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? panel.current)?.focus();
    return () => trigger?.focus?.();
  }, []);
  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.stopPropagation();
      if (!isLocked.current) close.current();
      return;
    }
    if (event.key !== "Tab" || !panel.current) return;
    const items = Array.from(
      panel.current.querySelectorAll<HTMLElement>(FOCUSABLE),
    );
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
  return (
    <div
      className="claims-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !locked) onClose();
      }}
    >
      <div
        ref={panel}
        className={`claims-dialog${wide ? " claims-dialog--wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <header className="claims-dialog__head">
          <h2 id={titleId}>{title}</h2>
          <button
            type="button"
            className="claims-dialog__close"
            onClick={onClose}
            disabled={locked}
            aria-label="Cerrar ventana"
          >
            ×
          </button>
        </header>
        {description && (
          <p id={descriptionId} className="claims-dialog__lead">
            {description}
          </p>
        )}
        {children}
      </div>
    </div>
  );
}
