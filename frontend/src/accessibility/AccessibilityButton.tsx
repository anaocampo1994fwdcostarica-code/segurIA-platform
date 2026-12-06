import type { Ref } from "react";
import AccessibilityIcon from "./AccessibilityIcon";

interface AccessibilityButtonProps {
  open: boolean;
  controlsId: string;
  onToggle: () => void;
  buttonRef?: Ref<HTMLButtonElement>;
}

/** Botón flotante que abre y cierra el menú de accesibilidad. */
function AccessibilityButton({
  open,
  controlsId,
  onToggle,
  buttonRef,
}: AccessibilityButtonProps) {
  return (
    <button
      ref={buttonRef}
      type="button"
      className="a11y-button"
      aria-label="Abrir menú de accesibilidad"
      aria-expanded={open}
      aria-controls={controlsId}
      aria-haspopup="dialog"
      onClick={onToggle}
    >
      <AccessibilityIcon size={32} />
    </button>
  );
}

export default AccessibilityButton;
