// Página TEMPORAL y técnica: comprueba la comunicación frontend → backend → PostgreSQL.
// No es el dashboard de SegurIA ni el módulo M01.
import {
  useSystemStatus,
  type SystemStatus,
} from "../../hooks/useSystemStatus";

const MESSAGES: Record<
  Exclude<SystemStatus["state"], "loading">,
  { title: string; text: string; tone: "ok" | "warning" | "error" }
> = {
  ready: {
    title: "Sistema disponible",
    text: "El servidor y la base de datos responden correctamente.",
    tone: "ok",
  },
  database_unavailable: {
    title: "Base de datos no disponible",
    text: "El servidor responde, pero la base de datos no está disponible en este momento.",
    tone: "warning",
  },
  backend_unavailable: {
    title: "Servidor no disponible",
    text: "No se pudo establecer conexión con el servidor de SegurIA.",
    tone: "error",
  },
  unexpected_error: {
    title: "Error inesperado",
    text: "Ocurrió un error al consultar el estado del sistema.",
    tone: "error",
  },
};

function SystemStatusPage() {
  const { status, retry } = useSystemStatus();
  const isLoading = status.state === "loading";
  const message = isLoading ? null : MESSAGES[status.state];

  return (
    <main className="page">
      <header className="page__header">
        <p className="brand">SegurIA</p>
        <p className="brand__tagline">Tu guía inteligente en seguros</p>
      </header>

      <section className="card" aria-labelledby="status-title">
        <h1 id="status-title" className="card__title">
          Estado del sistema
        </h1>
        <p className="card__note">Página técnica temporal de diagnóstico.</p>

        <div role="status" aria-live="polite" aria-busy={isLoading}>
          {isLoading ? (
            <p className="status status--loading">
              Comprobando el estado del sistema…
            </p>
          ) : (
            message && (
              <div className={`status status--${message.tone}`}>
                <h2 className="status__title">{message.title}</h2>
                <p>{message.text}</p>
              </div>
            )
          )}
        </div>

        {/* aria-disabled en lugar de disabled: el botón conserva el foco del teclado mientras carga. */}
        <button
          type="button"
          className="button"
          aria-disabled={isLoading}
          onClick={() => {
            if (!isLoading) retry();
          }}
        >
          Volver a comprobar
        </button>
      </section>
    </main>
  );
}

export default SystemStatusPage;
