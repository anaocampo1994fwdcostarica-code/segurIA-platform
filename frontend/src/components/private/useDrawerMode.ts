// El menú lateral pasa a panel desplegable cuando la ventana mide menos de 64rem del tamaño
// de texto vigente: así también responde al texto ampliado desde el menú de accesibilidad
// (las consultas de medios en rem no lo hacen).
import { useEffect, useState } from "react";

const BREAKPOINT_REM = 64;

function isNarrow(): boolean {
  const size = Number.parseFloat(
    window.getComputedStyle(document.documentElement).fontSize,
  );
  // Sin un valor en px (entornos sin maquetación) se usa el tamaño base del navegador.
  const root = Number.isFinite(size) && size > 0 && size < 100 ? size : 16;
  return window.innerWidth / root < BREAKPOINT_REM;
}

export function useDrawerMode(): boolean {
  const [drawer, setDrawer] = useState(isNarrow);
  useEffect(() => {
    const update = () => setDrawer(isNarrow());
    window.addEventListener("resize", update);
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["style", "data-a11y-text-size"],
    });
    update();
    return () => {
      window.removeEventListener("resize", update);
      observer.disconnect();
    };
  }, []);
  return drawer;
}
