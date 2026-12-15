import { Link } from "react-router-dom";
import PublicLink from "./PublicLink";
import type { PublicSession } from "./usePublicSession";

/** Accesos de la cabecera pública: de visitante o de la sesión, nunca ambos. */
export default function PublicAccess({
  session,
  loggingOut,
  onSelect,
  onLogout,
}: {
  session: PublicSession;
  loggingOut: boolean;
  onSelect: () => void;
  onLogout: () => void;
}) {
  return (
    <span
      className="home-navigation__auth"
      role="group"
      aria-label="Acceso de usuarios"
    >
      {session.kind === "guest" && (
        <>
          <PublicLink
            className="home-navigation__login"
            to="/iniciar-sesion"
            onClick={onSelect}
          >
            Inicio de sesión
          </PublicLink>
          <PublicLink
            className="home-navigation__register"
            to="/registro"
            onClick={onSelect}
          >
            Registrarse
          </PublicLink>
        </>
      )}
      {session.kind === "checking" && (
        <span className="home-navigation__checking" role="status">
          Comprobando su sesión…
        </span>
      )}
      {session.kind === "unconfirmed" && (
        <Link
          className="home-navigation__login"
          to="/inicio"
          onClick={onSelect}
        >
          Ir a mi panel
        </Link>
      )}
      {session.kind === "member" && (
        <>
          <Link
            className="home-navigation__login"
            to={session.dashboardPath}
            onClick={onSelect}
          >
            Ir a mi panel
          </Link>
          <Link
            className="home-navigation__register"
            to="/mi-cuenta"
            onClick={onSelect}
          >
            Mi cuenta
          </Link>
          <button
            type="button"
            className="home-navigation__logout"
            disabled={loggingOut}
            onClick={onLogout}
          >
            {loggingOut ? "Cerrando sesión…" : "Cerrar sesión"}
          </button>
        </>
      )}
    </span>
  );
}
