// Estructura de los portales privados: menú lateral según el rol, cabecera compacta y
// contenido. Es navegación: la autorización la decide siempre el backend.
import { useEffect, useId, useState } from "react";
import { Outlet } from "react-router-dom";
import { useAuth } from "../../auth/useAuth";
import PrivateHeader from "./PrivateHeader";
import Sidebar from "./Sidebar";
import { PORTALS } from "./portalIdentity";
import { useDrawer } from "./useDrawer";
import { useDrawerMode } from "./useDrawerMode";
import { useSidebarCollapsed } from "./useSidebarCollapsed";
import { NotificationsProvider } from "./NotificationsProvider";
import FloatingSeguroChat from "../intelligence/FloatingSeguroChat";

export default function PrivateLayout() {
  const { user, logout } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);
  const [collapsed, toggleCollapsed] = useSidebarCollapsed();
  const drawer = useDrawerMode();
  const menu = useDrawer(drawer);
  const menuId = useId();
  const portalName = user ? PORTALS[user.role].name : null;
  useEffect(() => {
    if (!portalName) return;
    const previous = document.title;
    document.title = portalName;
    return () => {
      document.title = previous;
    };
  }, [portalName]);
  if (!user) return null;

  async function endSession() {
    if (loggingOut) return;
    setLoggingOut(true);
    // El estado local se limpia al instante y el guardián redirige al inicio de sesión.
    await logout();
  }

  const classes = [
    "private-layout",
    `private-layout--${PORTALS[user.role].variant}`,
    drawer && "private-layout--drawer",
    !drawer && collapsed && "private-layout--collapsed",
    menu.open && "private-layout--open",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <NotificationsProvider enabled={user.role === "insured"}>
      <div className={classes}>
        <a className="skip-link" href="#contenido" inert={menu.open}>
          Saltar al contenido principal
        </a>
        {menu.open && (
          <div
            className="private-backdrop"
            aria-hidden="true"
            onClick={menu.close}
          />
        )}
        <Sidebar
          id={menuId}
          role={user.role}
          collapsed={collapsed}
          drawer={drawer}
          open={menu.open}
          loggingOut={loggingOut}
          panelRef={menu.panelRef}
          closeRef={menu.closeRef}
          onClose={menu.close}
          onNavigate={menu.navigated}
          onToggleCollapsed={toggleCollapsed}
          onLogout={() => void endSession()}
        />
        <div className="private-column" inert={menu.open}>
          <PrivateHeader
            user={user}
            drawer={drawer}
            open={menu.open}
            menuId={menuId}
            menuButtonRef={menu.menuButtonRef}
            onOpenMenu={menu.show}
          />
          <main id="contenido" className="private-main" tabIndex={-1}>
            <Outlet />
          </main>
        </div>
        {user.role === "insured" && (
          <FloatingSeguroChat drawer={drawer} inert={menu.open} />
        )}
      </div>
    </NotificationsProvider>
  );
}
