import { useEffect, useRef, useState } from "react";
import { Badge, Card, Logo } from "../../components/design-system";

const categories = [
  ["Médico", "Comprenda coberturas, condiciones y exclusiones de su seguro."],
  ["Automóvil", "Organice la información relevante para sus gestiones."],
  ["Vida", "Consulte información clara sobre su protección personal."],
  ["Viaje", "Encuentre orientación y contactos útiles cuando los necesite."],
  ["Hogar", "Mantenga sus documentos y referencias organizados."],
] as const;

const categoryIcons = {
  Médico: (
    <path d="M12 20s-7-4.35-7-9.2A3.8 3.8 0 0 1 12 8a3.8 3.8 0 0 1 7 2.8C19 15.65 12 20 12 20Z" />
  ),
  Automóvil: (
    <>
      <path d="m3 15 1.5-5h15L21 15" />
      <path d="M4 15h16v4H4zM7 19v1m10-1v1M6 13h2m8 0h2" />
    </>
  ),
  Vida: (
    <>
      <path d="M12 21s8-4 8-10V5l-8-3-8 3v6c0 6 8 10 8 10Z" />
      <path d="M12 8v6m-3-3h6" />
    </>
  ),
  Viaje: (
    <>
      <path d="m3 12 18-6-6 18-3-8-9-4Z" />
      <path d="m12 16 4-4" />
    </>
  ),
  Hogar: (
    <>
      <path d="m3 11 9-8 9 8v9H3z" />
      <path d="M9 20v-6h6v6" />
    </>
  ),
} as const;

function CategoryIcon({ name }: { name: keyof typeof categoryIcons }) {
  return (
    <svg
      className="home-category__icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      {categoryIcons[name]}
    </svg>
  );
}

function CompassIcon() {
  return (
    <svg
      className="home-visual-mark"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="12" cy="12" r="8" />
      <path d="m15 9-2 4-4 2 2-4 4-2Z" />
    </svg>
  );
}
const benefits = [
  [
    "01",
    "Comprenda sus pólizas",
    "Convierta la información técnica en explicaciones claras y responsables.",
  ],
  [
    "02",
    "Organice sus seguros",
    "Centralice sus referencias y documentos sintéticos en una experiencia ordenada.",
  ],
  [
    "03",
    "Reciba orientación",
    "Consulte información disponible con límites explícitos y trazabilidad.",
  ],
] as const;

function HomePage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const closeMenu = () => setMenuOpen(false);
  useEffect(() => {
    const closeWithEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && menuOpen) {
        closeMenu();
        menuButtonRef.current?.focus();
      }
    };
    window.addEventListener("keydown", closeWithEscape);
    return () => window.removeEventListener("keydown", closeWithEscape);
  }, [menuOpen]);
  return (
    <div className="home-page">
      <a className="skip-link" href="#contenido">
        Saltar al contenido principal
      </a>
      <header className="home-header">
        <div className="home-header__inner">
          <a
            href="#inicio"
            className="home-brand"
            onClick={closeMenu}
            aria-label="SegurIA, inicio"
          >
            <Logo />
          </a>
          <button
            type="button"
            className="home-menu-button"
            ref={menuButtonRef}
            aria-expanded={menuOpen}
            aria-controls="public-navigation"
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span aria-hidden="true">{menuOpen ? "×" : "☰"}</span>
            <span>{menuOpen ? "Cerrar menú" : "Abrir menú"}</span>
          </button>
          <nav
            id="public-navigation"
            className={`home-navigation ${menuOpen ? "home-navigation--open" : ""}`}
            aria-label="Navegación principal"
          >
            <a href="#como-funciona" onClick={closeMenu}>
              Cómo funciona
            </a>
            <a href="#capacidades" onClick={closeMenu}>
              Capacidades
            </a>
            <a href="#confianza" onClick={closeMenu}>
              Confianza
            </a>
            <a href="#categorias" onClick={closeMenu}>
              Seguros
            </a>
          </nav>
        </div>
      </header>
      <main id="contenido">
        <section id="inicio" className="home-hero" aria-labelledby="home-title">
          <div className="home-container home-hero__grid">
            <div className="home-hero__content">
              <Badge tone="info">Inteligencia que genera confianza</Badge>
              <h1 id="home-title">Tu guía inteligente en seguros.</h1>
              <p className="home-hero__lead">
                SegurIA le ayuda a comprender, organizar y consultar la
                información de sus seguros con claridad, responsabilidad y
                tecnología.
              </p>
              <div className="home-actions">
                <a
                  className="ds-button ds-button--primary"
                  href="#como-funciona"
                >
                  Conozca cómo funciona
                </a>
                <a
                  className="ds-button ds-button--secondary"
                  href="#capacidades"
                >
                  Ver capacidades
                </a>
              </div>
              <p className="home-disclaimer">
                Información orientativa. Confirme las decisiones de cobertura
                con su aseguradora.
              </p>
            </div>
            <div
              className="home-hero__visual"
              aria-label="Representación ilustrativa de información de seguros sintética"
              role="img"
            >
              <div className="home-visual-card home-visual-card--primary">
                <span className="home-visual-label">Resumen ilustrativo</span>
                <strong>Información clara</strong>
                <span>
                  Una vista ordenada para comprender mejor sus seguros.
                </span>
              </div>
              <div className="home-visual-card home-visual-card--secondary">
                <CompassIcon />
                <strong>Orientación responsable</strong>
                <span>Basada en la información disponible.</span>
              </div>
            </div>
          </div>
        </section>
        <section
          id="capacidades"
          className="home-section"
          aria-labelledby="capabilities-title"
        >
          <div className="home-container">
            <p className="home-eyebrow">Una experiencia más comprensible</p>
            <h2 id="capabilities-title">
              Información de seguros, con más claridad.
            </h2>
            <div className="home-benefits">
              {benefits.map(([number, title, text]) => (
                <Card key={number} className="home-benefit">
                  <span className="home-benefit__number">{number}</span>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </Card>
              ))}
            </div>
          </div>
        </section>
        <section
          id="categorias"
          className="home-section home-section--tinted"
          aria-labelledby="categories-title"
        >
          <div className="home-container">
            <p className="home-eyebrow">Para sus necesidades</p>
            <h2 id="categories-title">
              Cinco tipos de seguros en una experiencia ordenada.
            </h2>
            <div className="home-categories">
              {categories.map(([title, text]) => (
                <Card key={title} className="home-category">
                  <CategoryIcon name={title} />
                  <h3>Seguro {title.toLowerCase()}</h3>
                  <p>{text}</p>
                </Card>
              ))}
            </div>
          </div>
        </section>
        <section
          id="como-funciona"
          className="home-section"
          aria-labelledby="process-title"
        >
          <div className="home-container home-process">
            <div>
              <p className="home-eyebrow">Cómo funciona</p>
              <h2 id="process-title">
                Una guía para tomar mejores decisiones informadas.
              </h2>
              <p>
                La plataforma se construye para acompañarle con información
                comprensible, sin sustituir a su aseguradora ni a profesionales
                especializados.
              </p>
            </div>
            <ol className="home-steps">
              <li>
                <span className="home-step-number">01</span>
                <div>
                  <strong>Organice</strong>
                  <span>Sus seguros y referencias.</span>
                </div>
              </li>
              <li>
                <span className="home-step-number">02</span>
                <div>
                  <strong>Comprenda</strong>
                  <span>La información de sus pólizas.</span>
                </div>
              </li>
              <li>
                <span className="home-step-number">03</span>
                <div>
                  <strong>Consulte</strong>
                  <span>Orientación y seguimiento personal.</span>
                </div>
              </li>
            </ol>
          </div>
        </section>
        <section
          id="confianza"
          className="home-section home-section--deep"
          aria-labelledby="trust-title"
        >
          <div className="home-container home-trust">
            <div>
              <p className="home-eyebrow home-eyebrow--light">
                Confianza y responsabilidad
              </p>
              <h2 id="trust-title">
                Tecnología al servicio de una comprensión más responsable.
              </h2>
            </div>
            <div className="home-trust__points">
              <p>
                <strong>Privacidad por diseño.</strong> Durante el desarrollo y
                las demostraciones se utilizan únicamente datos sintéticos.
              </p>
              <p>
                <strong>IA con límites claros.</strong> La orientación depende
                de la información disponible y no constituye una garantía de
                cobertura.
              </p>
              <p>
                <strong>Decisiones informadas.</strong> Confirme siempre las
                condiciones con su aseguradora antes de actuar.
              </p>
            </div>
          </div>
        </section>
        <section
          className="home-section home-section--cta"
          aria-labelledby="cta-title"
        >
          <div className="home-container home-cta">
            <div>
              <p className="home-eyebrow">Próximamente</p>
              <h2 id="cta-title">
                Un nuevo punto de partida para comprender sus seguros.
              </h2>
            </div>
            <a className="ds-button ds-button--secondary" href="#inicio">
              Volver al inicio
            </a>
          </div>
        </section>
      </main>
      <footer className="home-footer">
        <div className="home-container home-footer__inner">
          <div>
            <Logo />
            <p>Tu guía inteligente en seguros.</p>
          </div>
          <div>
            <p>SegurIA · Costa Rica</p>
            <p className="home-footer__note">
              Página pública informativa con contenido sintético.
            </p>
          </div>
          <a href="/system-status">Estado técnico</a>
        </div>
      </footer>
    </div>
  );
}
export default HomePage;
