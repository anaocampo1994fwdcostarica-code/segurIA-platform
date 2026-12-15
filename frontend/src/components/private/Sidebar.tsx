// Menú lateral de los portales privados. En escritorio es fijo y puede contraerse; en
// pantallas angostas es un panel modal (el foco y el bloqueo los gestiona PrivateLayout).
import { useId, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { Logo } from "../design-system";
import type { UserRole } from "../../types/auth";
import Icon, { type IconName } from "./Icon";
import { NAVIGATION, PINNED, type NavItem } from "./navigation";
import { tipHandlers } from "./sidebarTip";
import { useNotifications } from "./notification-context";

function SidebarLink({
  item,
  onNavigate,
  unread,
}: {
  item: NavItem;
  onNavigate: () => void;
  unread?: number;
}) {
  return (
    <li>
      <NavLink
        className="sidebar-item"
        to={item.to}
        end={item.end}
        onClick={onNavigate}
        {...tipHandlers}
      >
        <Icon name={item.icon} />
        <span className="sidebar-item__label">{item.label}</span>
        {item.badge && (
          <span className="sidebar-item__badge" aria-label={item.badge}>
            {item.badge}
          </span>
        )}
        {typeof unread === "number" && unread > 0 && (
          <span
            className="notification-bell__count"
            aria-label={`${unread} sin leer`}
          >
            {unread}
          </span>
        )}
      </NavLink>
    </li>
  );
}

/** Grupo desplegable (patrón disclosure): se abre solo al entrar en su sección. */
function SidebarDisclosure({
  item,
  onNavigate,
}: {
  item: NavItem;
  onNavigate: () => void;
}) {
  const { pathname } = useLocation();
  // SeguroChat vive fuera de la sección (/asegurado/copilot), pero es una de sus opciones.
  const inSection =
    pathname === item.to ||
    pathname.startsWith(`${item.to}/`) ||
    Boolean(item.children?.some((child) => child.to === pathname));
  const [open, setOpen] = useState(inSection);
  const [wasInSection, setWasInSection] = useState(inSection);
  const listId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  if (wasInSection !== inSection) {
    setWasInSection(inSection);
    setOpen(inSection);
  }
  // Escape pliega el grupo; solo entonces se detiene, para no cerrar también el panel móvil.
  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Escape" || !open) return;
    event.stopPropagation();
    setOpen(false);
    buttonRef.current?.focus();
  }
  return (
    <li>
      <button
        ref={buttonRef}
        type="button"
        className={`sidebar-item sidebar-item--disclosure${inSection ? " sidebar-item--section" : ""}`}
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={onKeyDown}
      >
        <Icon name={item.icon} />
        <span className="sidebar-item__label">{item.label}</span>
      </button>
      <ul
        id={listId}
        className="sidebar-submenu"
        aria-label={item.label}
        hidden={!open}
      >
        {open &&
          item.children?.map((child) => (
            <li key={child.to}>
              <NavLink
                className="sidebar-item sidebar-item--child"
                to={child.to}
                end={child.end}
                onClick={onNavigate}
                onKeyDown={onKeyDown}
              >
                <span className="sidebar-item__label">{child.label}</span>
                {child.hint && (
                  <span className="sidebar-item__hint">{child.hint}</span>
                )}
              </NavLink>
            </li>
          ))}
      </ul>
    </li>
  );
}

function SidebarButton({
  icon,
  label,
  className = "",
  disabled,
  onClick,
}: {
  icon: IconName;
  label: string;
  className?: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`sidebar-item ${className}`}
      disabled={disabled}
      onClick={onClick}
      {...tipHandlers}
    >
      <Icon name={icon} />
      <span className="sidebar-item__label">{label}</span>
    </button>
  );
}

const ACCOUNT_LINKS: readonly NavItem[] = [
  { to: "/mi-cuenta", label: "Mi cuenta", icon: "account" },
];

export default function Sidebar({
  id,
  role,
  collapsed,
  drawer,
  open,
  loggingOut,
  panelRef,
  closeRef,
  onClose,
  onNavigate,
  onToggleCollapsed,
  onLogout,
}: {
  id: string;
  role: UserRole;
  collapsed: boolean;
  drawer: boolean;
  open: boolean;
  loggingOut: boolean;
  panelRef: Ref<HTMLDivElement>;
  closeRef: Ref<HTMLButtonElement>;
  onClose: () => void;
  onNavigate: () => void;
  onToggleCollapsed: () => void;
  onLogout: () => void;
}) {
  const groupId = useId();
  const { unread } = useNotifications();
  const modal = drawer && open;
  const groupedItems = NAVIGATION[role].flatMap((group) => group.items);
  const accountLinks = ACCOUNT_LINKS.filter(
    (account) => !groupedItems.some((item) => item.to === account.to),
  );
  return (
    <div
      id={id}
      ref={panelRef}
      className="private-sidebar"
      role={modal ? "dialog" : undefined}
      aria-modal={modal ? true : undefined}
      aria-label={modal ? "Menú del portal" : undefined}
    >
      <div className="private-sidebar__brand">
        <span className="private-sidebar__logo">
          <Logo inverse />
        </span>
        <span className="private-sidebar__mark">
          <Logo compact />
        </span>
        {drawer && (
          <button
            ref={closeRef}
            type="button"
            className="private-sidebar__close"
            aria-label="Cerrar menú"
            onClick={onClose}
          >
            <Icon name="close" />
          </button>
        )}
      </div>
      <nav className="private-sidebar__nav" aria-label="Navegación privada">
        <div className="private-sidebar__groups">
          {NAVIGATION[role].map((group, index) => (
            <div key={group.title} className="private-sidebar__group">
              <p id={`${groupId}-${index}`} className="private-sidebar__title">
                {group.title}
              </p>
              <ul aria-labelledby={`${groupId}-${index}`}>
                {group.items.map((item) =>
                  // Con el menú contraído el grupo es un enlace a su primera pantalla.
                  item.children && (drawer || !collapsed) ? (
                    <SidebarDisclosure
                      key={`${item.to}:${item.label}`}
                      item={item}
                      onNavigate={onNavigate}
                    />
                  ) : (
                    <SidebarLink
                      key={`${item.to}:${item.label}`}
                      item={item}
                      onNavigate={onNavigate}
                      unread={
                        item.to === "/asegurado/notificaciones"
                          ? unread
                          : undefined
                      }
                    />
                  ),
                )}
              </ul>
            </div>
          ))}
        </div>
        <ul className="private-sidebar__account" aria-label="Cuenta">
          {[...(PINNED[role] ?? []), ...accountLinks].map((item) => (
            <SidebarLink
              key={`${item.to}:${item.label}`}
              item={item}
              onNavigate={onNavigate}
            />
          ))}
        </ul>
      </nav>
      <div className="private-sidebar__footer">
        <SidebarButton
          icon="logout"
          label={loggingOut ? "Cerrando sesión…" : "Cerrar sesión"}
          disabled={loggingOut}
          onClick={onLogout}
        />
        {!drawer && (
          <SidebarButton
            icon={collapsed ? "expand" : "collapse"}
            label={collapsed ? "Expandir menú" : "Contraer menú"}
            className="private-sidebar__toggle"
            onClick={onToggleCollapsed}
          />
        )}
      </div>
    </div>
  );
}
