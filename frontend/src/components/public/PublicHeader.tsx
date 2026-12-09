import { useEffect, useRef, useState } from "react";
import Logo from "../design-system/Logo";
import PublicNavigation, { type PublicNavItem } from "./PublicNavigation";
import { useOptionalAuth } from "../../auth/useAuth";
import { roleHome } from "../../auth/roleHome";

const defaultItems: PublicNavItem[] = [
  { label: "Cómo funciona", href: "#como-funciona" },
  { label: "Capacidades", href: "#capacidades" },
  { label: "Confianza", href: "#confianza" },
  { label: "Seguros", href: "#categorias" },
];

function PublicHeader({ items = defaultItems }: { items?: PublicNavItem[] }) {
  const auth = useOptionalAuth();
  const [open, setOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);

  useEffect(() => {
    const closeWithEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && open) {
        close();
        menuButtonRef.current?.focus();
      }
    };
    window.addEventListener("keydown", closeWithEscape);
    return () => window.removeEventListener("keydown", closeWithEscape);
  }, [open]);

  return (
    <header className="home-header">
      <div className="home-header__inner">
        <a
          href="#inicio"
          className="home-brand"
          onClick={close}
          aria-label="SegurIA, inicio"
        >
          <Logo />
        </a>
        <PublicNavigation
          items={items}
          dashboardPath={
            auth?.status === "authenticated" && auth.user
              ? roleHome(auth.user.role)
              : null
          }
          open={open}
          onToggle={() => setOpen((current) => !current)}
          onSelect={close}
          menuButtonRef={menuButtonRef}
        />
      </div>
    </header>
  );
}

export default PublicHeader;
