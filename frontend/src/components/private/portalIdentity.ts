// Identidad visible de cada portal privado. Es solo presentación: no autoriza nada.
import type { UserRole } from "../../types/auth";

export interface PortalIdentity {
  name: string;
  descriptor: string;
  variant: "insured" | "business" | "admin";
  tag?: string;
}

export const PORTALS: Readonly<Record<UserRole, PortalIdentity>> =
  Object.freeze({
    insured: {
      name: "SegurIA",
      descriptor: "Portal del asegurado",
      variant: "insured",
    },
    insurer_manager: {
      name: "SegurIA Business",
      descriptor: "Portal de la aseguradora",
      variant: "business",
    },
    platform_admin: {
      name: "SegurIA Administración",
      descriptor: "Portal interno del proveedor tecnológico",
      variant: "admin",
      tag: "Uso interno",
    },
  });
