import type { ReactNode } from "react";
import { AccessibilityProvider } from "../../accessibility/AccessibilityProvider";
import AccessibilityWidget from "../../accessibility/AccessibilityWidget";
import PublicFooter from "./PublicFooter";
import PublicHeader from "./PublicHeader";

function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <AccessibilityProvider>
      <div className="home-page">
        <a className="skip-link" href="#contenido">
          Saltar al contenido principal
        </a>
        <PublicHeader />
        {children}
        <PublicFooter />
      </div>
      <AccessibilityWidget />
    </AccessibilityProvider>
  );
}

export default PublicLayout;
