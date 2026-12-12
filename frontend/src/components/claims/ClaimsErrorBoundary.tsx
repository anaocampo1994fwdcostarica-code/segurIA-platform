import { Component, type ErrorInfo, type ReactNode } from "react";
import { Alert, Button } from "../design-system";

/**
 * Límite de errores de Mis reembolsos: si algo falla al dibujar (por ejemplo, el servidor aún no
 * tiene la versión nueva y responde sin algún dato), se muestra un mensaje en lugar de dejar la
 * página en blanco, con la opción de reintentar.
 */
export default class ClaimsErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: Error, info: ErrorInfo) {
    // Solo el tipo de error: nunca datos del asegurado.
    console.error(
      "Mis reembolsos no pudo mostrarse:",
      error.name,
      info.componentStack?.split("\n")[1]?.trim(),
    );
  }
  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="claims-page">
        <h1>Mis reembolsos</h1>
        <Alert tone="error">
          No pudimos mostrar sus reembolsos. Es posible que el servidor no
          responda como se espera o que aún no se haya actualizado. Inténtelo de
          nuevo; si el problema continúa, avise a quien administra el sistema.
        </Alert>
        <Button type="button" onClick={() => this.setState({ failed: false })}>
          Reintentar
        </Button>
      </div>
    );
  }
}
