import { Badge, Card } from "../../components/design-system";
import PublicIcon, {
  type PublicIconName,
} from "../../components/public/PublicIcon";
import PublicLayout from "../../components/public/PublicLayout";
import PublicHeroCarousel from "../../components/public/PublicHeroCarousel";
import familyImage from "../../assets/imagenes/img familia.png";
import autoImage from "../../assets/imagenes/img seguro auto.png";
import lifeImage from "../../assets/imagenes/img vida.jpg";
import travelImage from "../../assets/imagenes/img viaje.jpg";
import homeImage from "../../assets/imagenes/img hogar.jpg";

const categories: Array<[string, string, PublicIconName, string]> = [
  [
    "Médico",
    "Comprenda coberturas, condiciones y exclusiones de su seguro.",
    "medical",
    familyImage,
  ],
  [
    "Automóvil",
    "Organice la información relevante para sus gestiones.",
    "car",
    autoImage,
  ],
  [
    "Vida",
    "Consulte información clara sobre su protección personal.",
    "life",
    lifeImage,
  ],
  [
    "Viaje",
    "Encuentre orientación y contactos útiles cuando los necesite.",
    "travel",
    travelImage,
  ],
  [
    "Hogar",
    "Mantenga sus documentos y referencias organizados.",
    "home",
    homeImage,
  ],
];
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
  return (
    <PublicLayout>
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
            <PublicHeroCarousel />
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
              {categories.map(([title, text, icon, image]) => (
                <Card key={title} className="home-category">
                  <img
                    className="home-category__image"
                    src={image}
                    alt=""
                    loading="lazy"
                  />
                  <PublicIcon name={icon} className="home-category__icon" />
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
    </PublicLayout>
  );
}
export default HomePage;
