import Logo from "../design-system/Logo";

function PublicFooter() {
  return (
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
  );
}

export default PublicFooter;
