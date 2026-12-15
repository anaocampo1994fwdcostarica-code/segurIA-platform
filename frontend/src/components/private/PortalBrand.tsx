import { Logo } from "../design-system";
import type { UserRole } from "../../types/auth";
import { PORTALS } from "./portalIdentity";

export default function PortalBrand({ role }: { role: UserRole }) {
  const portal = PORTALS[role];
  return (
    <div className={`private-brand private-brand--${portal.variant}`}>
      <span className="private-brand__mark">
        <Logo compact decorative />
      </span>
      <p className="private-brand__text">
        <span className="private-brand__name">{portal.name}</span>
        <span className="private-brand__descriptor">{portal.descriptor}</span>
      </p>
      {portal.tag && <span className="private-brand__tag">{portal.tag}</span>}
    </div>
  );
}
