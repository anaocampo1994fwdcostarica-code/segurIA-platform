import type { ReactNode, RefObject } from "react";

export interface PublicNavItem {
  label: string;
  href: string;
}

interface PublicNavigationProps {
  items: PublicNavItem[];
  /** Accesos según la sesión (ver PublicAccess). */
  access: ReactNode;
  open: boolean;
  onToggle: () => void;
  onSelect: () => void;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
}

function PublicNavigation({
  items,
  access,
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
        {access}
      </nav>
    </>
  );
}

export default PublicNavigation;
