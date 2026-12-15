// Cabecera compacta: identidad del portal, persona, rol y acceso al perfil.
import type { Ref } from "react";
import { NavLink } from "react-router-dom";
import { ROLE_HOME, ROLE_LABELS } from "../../auth/roleHome";
import type { SessionUser } from "../../types/auth";
import Icon from "./Icon";
import PortalBrand from "./PortalBrand";
import NotificationBell from "./NotificationBell";
import { PORTALS } from "./portalIdentity";

const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toLocaleUpperCase("es-CR"))
    .join("");

export default function PrivateHeader({
  user,
  drawer,
  open,
  menuId,
  menuButtonRef,
  onOpenMenu,
}: {
  user: SessionUser;
  drawer: boolean;
  open: boolean;
  menuId: string;
  menuButtonRef: Ref<HTMLButtonElement>;
  onOpenMenu: () => void;
}) {
  return (
    <header
      className={`private-header private-header--${PORTALS[user.role].variant}`}
    >
      {drawer && (
        <button
          ref={menuButtonRef}
          type="button"
          className="private-header__menu"
          aria-label="Abrir menú"
          aria-expanded={open}
          aria-controls={menuId}
          onClick={onOpenMenu}
        >
          <Icon name="menu" />
        </button>
      )}
      <PortalBrand role={user.role} />
      {user.role === "insured" && <NotificationBell />}
      <div className="private-header__user">
        <span className="private-header__avatar" aria-hidden="true">
          {initials(user.fullName)}
        </span>
        <p className="private-header__identity">
          <span className="private-header__name">{user.fullName}</span>
          <span className="private-header__role">{ROLE_LABELS[user.role]}</span>
        </p>
      </div>
      <NavLink
        className="private-header__profile"
        to={`${ROLE_HOME[user.role]}/perfil`}
      >
        <Icon name="profile" />
        <span>Mi perfil</span>
      </NavLink>
    </header>
  );
}
