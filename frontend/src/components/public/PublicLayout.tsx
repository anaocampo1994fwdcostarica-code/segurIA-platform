import type { ReactNode } from "react";
import PublicFooter from "./PublicFooter";
import PublicHeader from "./PublicHeader";

function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="home-page">
      <a className="skip-link" href="#contenido">
        Saltar al contenido principal
      </a>
      <PublicHeader />
      {children}
      <PublicFooter />
    </div>
  );
}

export default PublicLayout;
