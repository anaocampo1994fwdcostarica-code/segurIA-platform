import { insuranceCategories } from "../../data/insuranceCategories";
import PublicLink from "./PublicLink";

function PublicFooter() {
  return (
    <footer className="home-footer">
      <div className="home-container home-footer__columns">
        <div>
          <h2>SegurIA</h2>
          <p>Tu guía inteligente en seguros.</p>
          <p>Inteligencia que genera confianza.</p>
          <p>Costa Rica.</p>
        </div>
        <div>
          <h2>Explore sus seguros</h2>
          {insuranceCategories.map((item) => (
            <PublicLink key={item.slug} to={`/seguros/${item.slug}`}>
              Seguro {item.title.toLowerCase()}
            </PublicLink>
          ))}
        </div>
        <div>
          <h2>Acerca de SegurIA</h2>
          <PublicLink to="/#como-funciona">Cómo funciona</PublicLink>
          <PublicLink to="/#capacidades">Nuestras capacidades</PublicLink>
          <PublicLink to="/#confianza">Confianza y responsabilidad</PublicLink>
        </div>
        <div>
          <h2>Recursos y ayuda</h2>
          <PublicLink to="/#faq-title">Preguntas frecuentes</PublicLink>
          <PublicLink to="/#confianza">Privacidad por diseño</PublicLink>
          <PublicLink to="/system-status">Estado técnico</PublicLink>
        </div>
      </div>
      <div className="home-footer__bar">
        © 2026 SegurIA · Costa Rica · Plataforma en desarrollo. Contenido
        demostrativo sintético.
      </div>
    </footer>
  );
}

export default PublicFooter;
