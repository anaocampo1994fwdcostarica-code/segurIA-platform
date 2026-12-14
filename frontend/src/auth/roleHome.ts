// Portal de inicio de cada rol oficial (tarea 1.6). Es navegación (experiencia de usuario):
// la autorización real la decide siempre el backend con el rol leído de la base de datos.
import type { UserRole } from "../types/auth";

export const ROLE_HOME: Readonly<Record<UserRole, string>> = Object.freeze({
  insured: "/asegurado",
  insurer_manager: "/aseguradora",
  platform_admin: "/admin",
});

// Única fuente de las denominaciones visibles de los roles (no cambia los identificadores).
export const ROLE_LABELS: Readonly<Record<UserRole, string>> = Object.freeze({
  insured: "Asegurado",
  insurer_manager: "Administrador de aseguradora",
  platform_admin: "Administrador de plataforma",
});

/** Ruta de inicio del rol; ante un rol desconocido, la cuenta (nunca un portal ajeno). */
export function roleHome(role: string | null | undefined): string {
  return role && Object.hasOwn(ROLE_HOME, role)
    ? ROLE_HOME[role as UserRole]
    : "/mi-cuenta";
}
