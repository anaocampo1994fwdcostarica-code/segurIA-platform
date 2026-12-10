// Módulos del menú lateral por rol, agrupados. Solo presentación: las rutas las definen
// roleRoutes/AppRoutes y las protege RequireRole.
import type { UserRole } from "../../types/auth";
import type { IconName } from "./Icon";

export interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  /** Coincidencia exacta (inicio de cada portal). */
  end?: boolean;
}

export interface NavGroup {
  title: string;
  items: readonly NavItem[];
}

const item = (to: string, label: string, icon: IconName): NavItem => ({
  to,
  label,
  icon,
});
const home = (to: string): NavItem => ({
  ...item(to, "Inicio", "home"),
  end: true,
});

/** Módulos fijos junto a la cuenta: siempre visibles aunque la lista se desplace. */
export const PINNED: Readonly<Partial<Record<UserRole, readonly NavItem[]>>> = {
  insured: [item("/asegurado/privacidad", "Privacidad", "privacy")],
};

export const NAVIGATION: Readonly<Record<UserRole, readonly NavGroup[]>> = {
  insured: [
    {
      title: "General",
      items: [home("/asegurado")],
    },
    {
      title: "Mis seguros",
      items: [
        item("/asegurado/polizas", "Mis pólizas", "policy"),
        item("/asegurado/documentos", "Mis documentos", "folder"),
        item("/asegurado/reembolsos", "Reembolsos", "refund"),
        item("/asegurado/finanzas", "Finanzas", "finance"),
      ],
    },
    {
      title: "Orientación",
      items: [
        item("/asegurado/asistencia", "Asistencia", "assistance"),
        item("/asegurado/proveedores", "Proveedores", "providers"),
        item("/asegurado/copilot", "Asistente IA", "copilot"),
        item("/asegurado/conocimiento", "Conocimiento", "knowledge"),
      ],
    },
  ],
  insurer_manager: [
    { title: "General", items: [home("/aseguradora")] },
    {
      title: "Gestión institucional",
      items: [
        item("/aseguradora/productos", "Productos", "product"),
        item("/aseguradora/proveedores", "Proveedores", "providers"),
        item("/aseguradora/documentos", "Documentos", "document"),
      ],
    },
    {
      title: "Contenido",
      items: [
        item("/aseguradora/conocimiento", "Conocimiento", "knowledge"),
        item("/aseguradora/catalogos", "Catálogos", "folder"),
      ],
    },
  ],
  platform_admin: [
    { title: "General", items: [home("/admin")] },
    {
      title: "Contenido",
      items: [
        item("/admin/conocimiento", "Conocimiento", "knowledge"),
        item("/admin/catalogos", "Catálogos", "folder"),
      ],
    },
  ],
};
