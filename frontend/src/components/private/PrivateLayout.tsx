// Estructura inicial de los portales privados (tarea 1.6): marca, navegación según el rol,
// persona autenticada y cierre de sesión. Los dashboards completos llegan en fases posteriores.
import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { Button, Logo } from "../design-system";
import { useAuth } from "../../auth/useAuth";
import { ROLE_HOME, ROLE_LABELS } from "../../auth/roleHome";

export default function PrivateLayout() {
  const { user, logout } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);
  if (!user) return null;

  async function endSession() {
    if (loggingOut) return;
    setLoggingOut(true);
    // El estado local se limpia al instante y el guardián redirige al inicio de sesión.
    await logout();
  }

  return (
    <div className="private-layout">
      <header className="private-header">
        <div className="private-header__inner">
          <Logo compact />
          <nav className="private-nav" aria-label="Navegación privada">
            <NavLink to={ROLE_HOME[user.role]} end>
              Inicio
            </NavLink>
            {user.role === "insured" && (
              <>
                <NavLink to="/asegurado/polizas">Mis pólizas</NavLink>
                <NavLink to="/asegurado/reembolsos">Reembolsos</NavLink>
                <NavLink to="/asegurado/finanzas">Finanzas</NavLink>
                <NavLink to="/asegurado/asistencia">Asistencia</NavLink>
                <NavLink to="/asegurado/proveedores">Proveedores</NavLink>
                <NavLink to="/asegurado/documentos">Mis documentos</NavLink>
                <NavLink to="/asegurado/copilot">Copilot</NavLink>
                <NavLink to="/asegurado/agentes">Agentes IA</NavLink>
                <NavLink to="/asegurado/conocimiento">Conocimiento</NavLink>
                <NavLink to="/asegurado/notificaciones">Notificaciones</NavLink>
                <NavLink to="/asegurado/privacidad">Privacidad</NavLink>
              </>
            )}
            {user.role === "insurer_manager" && (
              <>
                <NavLink to="/aseguradora/productos">Productos</NavLink>
                <NavLink to="/aseguradora/proveedores">Proveedores</NavLink>
                <NavLink to="/aseguradora/documentos">Documentos</NavLink>
                <NavLink to="/aseguradora/conocimiento">Conocimiento</NavLink>
              </>
            )}
            {user.role === "platform_admin" && (
              <>
                <NavLink to="/admin/conocimiento">Conocimiento</NavLink>
                <NavLink to="/admin" end>
                  Administración
                </NavLink>
              </>
            )}
            <NavLink to={`${ROLE_HOME[user.role]}/perfil`}>Mi perfil</NavLink>
            <NavLink to="/mi-cuenta">Mi cuenta</NavLink>
            <NavLink to="/">Inicio público</NavLink>
            <NavLink to="/cuenta/eliminar">Eliminar cuenta</NavLink>
          </nav>
          <div className="private-header__user">
            <span className="private-header__name">{user.fullName}</span>
            <span className="private-header__role">
              {ROLE_LABELS[user.role]}
            </span>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void endSession()}
            disabled={loggingOut}
          >
            {loggingOut ? "Cerrando sesión…" : "Cerrar sesión"}
          </Button>
        </div>
      </header>
      <main id="contenido" className="private-main" tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  );
}
