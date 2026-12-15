// Con el menú contraído, el nombre de cada elemento (que sigue siendo su nombre accesible)
// se muestra como ayuda junto al icono al pasar el cursor o recibir el foco.
import type { KeyboardEvent, SyntheticEvent } from "react";

const DISMISSED = "data-tip-dismissed";

function place(event: SyntheticEvent<HTMLElement>) {
  const target = event.currentTarget;
  const box = target.getBoundingClientRect();
  target.style.setProperty("--tip-top", `${box.top + box.height / 2}px`);
}
const reset = (event: SyntheticEvent<HTMLElement>) =>
  event.currentTarget.removeAttribute(DISMISSED);

export const tipHandlers = {
  onMouseEnter: place,
  onFocus: place,
  onMouseLeave: reset,
  onBlur: reset,
  // Escape descarta la ayuda sin mover el foco (WCAG 1.4.13).
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") event.currentTarget.setAttribute(DISMISSED, "");
  },
};
