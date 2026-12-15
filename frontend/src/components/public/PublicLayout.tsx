import type { ReactNode } from "react";
import { useInRouterContext } from "react-router-dom";
import AccessibilityShell from "../../accessibility/AccessibilityShell";
import PublicFooter from "./PublicFooter";
import PublicHeader from "./PublicHeader";
import RouteArrival from "./RouteArrival";

function PublicLayout({ children }: { children: ReactNode }) {
  const routed = useInRouterContext();
  return (
    <AccessibilityShell>
      <div className="home-page">
        <a className="skip-link" href="#contenido">
          Saltar al contenido principal
        </a>
        <PublicHeader />
        {children}
        <PublicFooter />
        {routed && <RouteArrival />}
      </div>
    </AccessibilityShell>
  );
}

export default PublicLayout;
