// Enlace interno de las páginas públicas: navega sin recargar, así la sesión en memoria se
// conserva (una recarga gasta una solicitud CSRF y una renovación). Fuera de un router
// (piezas aisladas) es un enlace normal.
import type { AnchorHTMLAttributes } from "react";
import { Link, useInRouterContext } from "react-router-dom";

export default function PublicLink({
  to,
  children,
  ...props
}: Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & { to: string }) {
  if (useInRouterContext())
    return (
      <Link to={to} {...props}>
        {children}
      </Link>
    );
  return (
    <a href={to} {...props}>
      {children}
    </a>
  );
}
