import type { RefObject } from "react";
import { Link } from "react-router-dom";

export interface PublicNavItem {
  label: string;
  href: string;
}

interface PublicNavigationProps {
  items: PublicNavItem[];
  dashboardPath: string | null;
  open: boolean;
  onToggle: () => void;
  onSelect: () => void;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
}

function PublicNavigation({
  items,
  dashboardPath,
  open,
  onToggle,
  onSelect,
  menuButtonRef,
}: PublicNavigationProps) {
  return (
    <>
      <button
        type="button"
        className="home-menu-button"
        ref={menuButtonRef}
        aria-expanded={open}
        aria-controls="public-navigation"
        onClick={onToggle}
      >
        <span aria-hidden="true">{open ? "×" : "☰"}</span>
        <span>{open ? "Cerrar menú" : "Abrir menú"}</span>
      </button>
      <nav
        id="public-navigation"
        className={`home-navigation ${open ? "home-navigation--open" : ""}`}
        aria-label="Navegación principal"
      >
        {items.map((item) => (
          <a key={item.href} href={item.href} onClick={onSelect}>
            {item.label}
          </a>
        ))}
        {dashboardPath && (
          <Link
            className="home-navigation__login"
            to={dashboardPath}
            onClick={onSelect}
          >
            Ir a mi panel
          </Link>
        )}
        <span className="home-navigation__auth" aria-label="Acceso de usuarios">
          <a
            className="home-navigation__login"
            href="/iniciar-sesion"
            onClick={onSelect}
          >
            Inicio de sesión
          </a>
          <a
            className="home-navigation__register"
            href="/registro"
            onClick={onSelect}
          >
            Registrarse
          </a>
        </span>
      </nav>
    </>
  );
}

export default PublicNavigation;
