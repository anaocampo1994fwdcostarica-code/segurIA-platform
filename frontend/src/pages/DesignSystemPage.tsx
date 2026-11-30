import {
  Alert,
  Badge,
  Button,
  Card,
  FormField,
  IconButton,
  Logo,
  Spinner,
} from "../components/design-system";

const colors = [
  ["Azul profundo", "#07075C", "ocean-900"],
  ["Azul océano", "#0077AA", "ocean-700"],
  ["Cian", "#00B4D4", "ocean-500"],
  ["Celeste", "#90E0EF", "ocean-300"],
  ["Azul hielo", "#CAF0F8", "ocean-100"],
  ["Blanco", "#FFFFFF", "white"],
] as const;

function DesignSystemPage() {
  return (
    <main className="ds-page">
      <div className="ds-shell">
        <header className="ds-header">
          <div>
            <Logo />
            <p className="ds-note">Sistema de diseño · Rev. 3</p>
          </div>
          <Badge tone="info">Solo desarrollo</Badge>
        </header>
        <section className="ds-section" aria-labelledby="identity-title">
          <h1 id="identity-title">Identidad visual</h1>
          <p>Tu guía inteligente en seguros.</p>
          <div className="ds-row">
            <Logo compact />
            <span className="ds-note">
              Isotipo para espacios reducidos · mínimo recomendado: 24 px.
            </span>
          </div>
        </section>
        <section className="ds-section" aria-labelledby="colors-title">
          <h2 id="colors-title">Paleta Ocean Breeze</h2>
          <div className="ds-grid">
            {colors.map(([name, hex, token]) => (
              <div
                key={token}
                className={`ds-swatch ${["ocean-500", "ocean-300", "ocean-100", "white"].includes(token) ? "ds-swatch--light" : ""}`}
                style={{ backgroundColor: hex }}
              >
                <strong>{name}</strong>
                <div className="ds-code">
                  {hex} · --{token}
                </div>
              </div>
            ))}
          </div>
        </section>
        <section className="ds-section" aria-labelledby="type-title">
          <h2 id="type-title">Tipografía</h2>
          <div className="ds-grid">
            <Card>
              <h3>Manrope · títulos</h3>
              <p
                style={{
                  fontFamily: "var(--font-heading)",
                  fontSize: "2rem",
                  fontWeight: 700,
                }}
              >
                Inteligencia que genera confianza.
              </p>
              <span className="ds-note">32–40 px · peso 700</span>
            </Card>
            <Card>
              <h3>Inter · contenido</h3>
              <p style={{ fontFamily: "var(--font-body)", fontSize: "1rem" }}>
                Información clara, responsable y accesible.
              </p>
              <span className="ds-note">16 px · peso 400</span>
            </Card>
          </div>
        </section>
        <section className="ds-section" aria-labelledby="components-title">
          <h2 id="components-title">Componentes fundamentales</h2>
          <div className="ds-grid">
            <Card>
              <h3>Acciones</h3>
              <div className="ds-row">
                <Button>Continuar</Button>
                <Button variant="secondary">Secundaria</Button>
                <Button variant="ghost" size="sm">
                  Cancelar
                </Button>
                <IconButton label="Más opciones">⋯</IconButton>
              </div>
            </Card>
            <Card>
              <h3>Estados</h3>
              <div className="ds-row">
                <Badge tone="success">Disponible</Badge>
                <Badge tone="warning">Revisión</Badge>
                <Badge tone="error">Error</Badge>
                <Spinner />
              </div>
              <div className="ds-section">
                <Alert tone="info" title="Información">
                  Consulte la información disponible.
                </Alert>
              </div>
            </Card>
            <Card>
              <h3>Formulario</h3>
              <FormField
                label="Correo electrónico"
                type="email"
                placeholder="nombre@ejemplo.com"
                hint="Nunca incluya una contraseña."
              />
            </Card>
          </div>
        </section>
        <section className="ds-section" aria-labelledby="states-title">
          <h2 id="states-title">Carga y error</h2>
          <div className="ds-grid">
            <Alert tone="warning" title="En revisión">
              La información disponible no permite confirmar esta cobertura.
            </Alert>
            <Alert tone="error" title="Error">
              No fue posible procesar el documento.
            </Alert>
            <Button loading>Procesando</Button>
          </div>
        </section>
      </div>
    </main>
  );
}

export default DesignSystemPage;
