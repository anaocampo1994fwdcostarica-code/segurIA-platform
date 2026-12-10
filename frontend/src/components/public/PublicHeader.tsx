import { useEffect, useRef, useState } from "react";
import Logo from "../design-system/Logo";
import PublicNavigation, { type PublicNavItem } from "./PublicNavigation";
import PublicAccess from "./PublicAccess";
import { usePublicSession } from "./usePublicSession";
import { useOptionalAuth } from "../../auth/useAuth";

const defaultItems: PublicNavItem[] = [
  { label: "Cómo funciona", href: "#como-funciona" },
  { label: "Capacidades", href: "#capacidades" },
  { label: "Confianza", href: "#confianza" },
  { label: "Seguros", href: "#categorias" },
];

function PublicHeader({ items = defaultItems }: { items?: PublicNavItem[] }) {
  const auth = useOptionalAuth();
  const session = usePublicSession();
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [loggedOut, setLoggedOut] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);
  const unconfirmed = auth?.notice === "logout-unconfirmed";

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

  // El botón "Cerrar sesión" desaparece: el foco pasa al aviso del resultado.
  useEffect(() => {
    if (loggedOut) noticeRef.current?.focus();
  }, [loggedOut]);

  async function endSession() {
    if (!auth || loggingOut) return;
    setLoggingOut(true);
    await auth.logout();
    setLoggingOut(false);
    setOpen(false);
    setLoggedOut(true);
  }

  async function retryLogout() {
    setRetrying(true);
    await auth?.retryLogout();
    setRetrying(false);
  }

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
          access={
            <PublicAccess
              session={session}
              loggingOut={loggingOut}
              onSelect={close}
              onLogout={() => void endSession()}
            />
          }
          open={open}
          onToggle={() => setOpen((current) => !current)}
          onSelect={close}
          menuButtonRef={menuButtonRef}
        />
      </div>
      {loggedOut && session.kind === "guest" && (
        <div
          ref={noticeRef}
          className="home-header__notice"
          role={unconfirmed ? "alert" : "status"}
          tabIndex={-1}
        >
          {unconfirmed ? (
            <>
              <span>
                No pudimos confirmar el cierre de su sesión en el servidor.
              </span>
              <button
                type="button"
                className="home-header__retry"
                disabled={retrying}
                onClick={() => void retryLogout()}
              >
                Reintentar el cierre de sesión
              </button>
            </>
          ) : (
            "Su sesión se cerró."
          )}
        </div>
      )}
    </header>
  );
}

export default PublicHeader;
