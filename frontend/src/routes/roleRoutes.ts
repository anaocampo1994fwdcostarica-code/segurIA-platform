// Fuente única de las rutas exclusivas de cada rol: Routing.tsx las protege con RequireRole y
// el inicio de sesión las consulta para no enviar a nadie a un portal ajeno. Solo datos (sin
// páginas) para que ambos puedan importarlo sin ciclos.
import type { UserRole } from "../types/auth";

export const ROLE_ROUTES = {
  insured: [
    "/asegurado",
    "/asegurado/asistencia",
    "/asegurado/proveedores",
    "/asegurado/red-atencion",
    "/asegurado/polizas",
    "/asegurado/beneficios",
    "/asegurado/estimar-costos",
    "/asegurado/preanalisis",
    "/asegurado/reembolsos",
    "/asegurado/finanzas",
    "/asegurado/agentes",
    "/asegurado/agentes/:agentId",
    "/asegurado/polizas/:policyId",
    "/asegurado/polizas/:policyId/analisis",
    "/asegurado/copilot",
    "/asegurado/conocimiento",
    "/asegurado/documentos",
    "/asegurado/notificaciones",
    "/asegurado/privacidad",
    "/asegurado/perfil",
  ],
  insurer_manager: [
    "/aseguradora",
    "/aseguradora/proveedores",
    "/aseguradora/productos",
    "/aseguradora/documentos",
    "/aseguradora/conocimiento",
    "/aseguradora/catalogos",
    "/aseguradora/perfil",
  ],
  platform_admin: [
    "/admin",
    "/admin/conocimiento",
    "/admin/catalogos",
    "/admin/perfil",
  ],
} as const satisfies Record<UserRole, readonly string[]>;

export type RolePath = (typeof ROLE_ROUTES)[UserRole][number];
