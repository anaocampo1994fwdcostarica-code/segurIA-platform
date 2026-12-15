// Módulos del menú lateral por rol, agrupados. Solo presentación: las rutas las definen
// roleRoutes/AppRoutes y las protege RequireRole.
import type { UserRole } from "../../types/auth";
import { AGENTS, AGENTS_PATH, CHAT_PATH, agentPath } from "../agents/catalog";
import type { IconName } from "./Icon";

export interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  /** Coincidencia exacta (inicio de cada portal). */
  end?: boolean;
  /** Subopciones: el elemento se muestra como grupo desplegable. */
  children?: readonly (Pick<NavItem, "to" | "label" | "end"> & {
    /** Texto secundario junto a la etiqueta (p. ej. el nombre técnico del agente). */
    hint?: string;
  })[];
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

const agentsMenu: NavItem = {
  ...item(AGENTS_PATH, "Agentes IA", "copilot"),
  children: [
    { to: AGENTS_PATH, label: "Catálogo de agentes", end: true },
    ...AGENTS.map((agent) => ({
      to: agentPath(agent.id),
      label: agent.title,
      // Sin texto secundario cuando el nombre corto ya es el técnico (SeguroChat).
      hint: agent.title === agent.name ? undefined : agent.name,
    })),
  ],
};

/** Módulos fijos junto a la cuenta: siempre visibles aunque la lista se desplace. */
export const PINNED: Readonly<Partial<Record<UserRole, readonly NavItem[]>>> =
  {};

export const NAVIGATION: Readonly<Record<UserRole, readonly NavGroup[]>> = {
  insured: [
    {
      title: "General",
      items: [home("/asegurado")],
    },
    {
      title: "Mis seguros",
      items: [
        item("/asegurado/polizas", "Analizar mi póliza", "policy"),
        item("/asegurado/beneficios", "Mis beneficios", "product"),
        item("/asegurado/estimar-costos", "Estimar costos", "finance"),
      ],
    },
    {
      title: "Mis trámites",
      items: [
        item("/asegurado/preanalisis", "Preanálisis de cobertura", "document"),
        item("/asegurado/reembolsos", "Mis reembolsos", "refund"),
        item("/asegurado/documentos", "Mis documentos", "folder"),
      ],
    },
    {
      title: "Servicios",
      items: [
        item("/asegurado/red-atencion", "Red de atención", "providers"),
        item("/asegurado/finanzas", "Mis finanzas", "finance"),
        item("/asegurado/asistencia", "Asistencias", "assistance"),
      ],
    },
    {
      title: "Orientación",
      items: [
        agentsMenu,
        item(CHAT_PATH, "SeguroChat", "copilot"),
        item("/asegurado/conocimiento", "Centro de ayuda", "knowledge"),
      ],
    },
    {
      title: "Cuenta",
      items: [
        item("/mi-cuenta", "Mi cuenta", "account"),
        item("/asegurado/privacidad", "Privacidad", "privacy"),
      ],
    },
  ],
  insurer_manager: [
    { title: "General", items: [home("/aseguradora")] },
    {
      title: "Gestión de seguros",
      items: [
        item("/aseguradora/productos", "Productos y planes", "product"),
        item(
          "/aseguradora/documentos",
          "Condiciones contractuales",
          "document",
        ),
      ],
    },
    {
      title: "Servicios",
      items: [
        item("/aseguradora/proveedores", "Proveedores", "providers"),
        item("/aseguradora/catalogos", "Catálogos de servicios", "folder"),
      ],
    },
    {
      title: "Información",
      items: [
        item("/aseguradora/conocimiento", "Base de conocimiento", "knowledge"),
        item("/aseguradora#reportes", "Reportes", "finance"),
      ],
    },
    {
      title: "Cuenta",
      items: [item("/mi-cuenta", "Mi cuenta", "account")],
    },
  ],
  platform_admin: [
    { title: "General", items: [home("/admin")] },
    {
      title: "Gestión institucional",
      items: [
        item("/admin#organizaciones", "Aseguradoras y usuarios", "users"),
      ],
    },
    {
      title: "Supervisión",
      items: [
        item("/admin#motor-ia", "Motor de inteligencia artificial", "copilot"),
        item("/admin#auditoria", "Auditoría", "privacy"),
      ],
    },
    {
      title: "Información",
      items: [
        item("/admin/conocimiento", "Base de conocimiento", "knowledge"),
        item("/admin/catalogos", "Catálogos", "folder"),
      ],
    },
    { title: "Cuenta", items: [item("/mi-cuenta", "Mi cuenta", "account")] },
  ],
};
