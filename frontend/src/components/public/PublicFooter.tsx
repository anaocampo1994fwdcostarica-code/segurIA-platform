import Logo from "../design-system/Logo";
import { insuranceCategories } from "../../data/insuranceCategories";

function PublicFooter() {
  return (
    <footer className="home-footer">
      <div className="home-container home-footer__columns">
        <div>
          <Logo />
          <p>Tu guía inteligente en seguros.</p>
          <p>Inteligencia que genera confianza.</p>
        </div>
        <div>
          <h2>Explore sus seguros</h2>
          {insuranceCategories.map((item) => (
            <a key={item.slug} href={`/seguros/${item.slug}`}>
              Seguro {item.title.toLowerCase()}
            </a>
          ))}
        </div>
        <div>
          <h2>Acerca de SegurIA</h2>
          <a href="/#como-funciona">Cómo funciona</a>
          <a href="/#capacidades">Nuestras capacidades</a>
          <a href="/#confianza">Confianza y responsabilidad</a>
        </div>
        <div>
          <h2>Recursos y ayuda</h2>
          <a href="/#faq-title">Preguntas frecuentes</a>
          <a href="/#confianza">Privacidad por diseño</a>
          <a href="/system-status">Estado técnico</a>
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
