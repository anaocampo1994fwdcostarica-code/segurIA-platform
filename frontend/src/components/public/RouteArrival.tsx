// Al navegar sin recargar entre páginas públicas se reproduce lo que hacía el navegador:
// empezar arriba o en la sección enlazada, con el foco allí.
import { useEffect } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

function focusTarget(target: HTMLElement) {
  if (!target.hasAttribute("tabindex")) {
    target.setAttribute("tabindex", "-1");
    target.setAttribute("data-route-target", "");
  }
  target.focus({ preventScroll: true });
}

export default function RouteArrival() {
  const { hash, key } = useLocation();
  const type = useNavigationType();

  useEffect(() => {
    const section = hash ? document.getElementById(hash.slice(1)) : null;
    if (section) {
      section.scrollIntoView?.();
      focusTarget(section);
      return;
    }
    // Atrás, adelante y la primera carga conservan la posición del navegador.
    if (type === "POP") return;
    if (window.scrollY > 0) window.scrollTo(0, 0);
    const main = document.getElementById("contenido");
    if (main) focusTarget(main);
  }, [hash, key, type]);

  return null;
}
