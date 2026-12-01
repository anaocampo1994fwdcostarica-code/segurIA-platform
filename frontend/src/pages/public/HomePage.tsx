import { Card } from "../../components/design-system";
import PublicLayout from "../../components/public/PublicLayout";
import PublicHeroCarousel from "../../components/public/PublicHeroCarousel";
import InsuranceCategoryCarousel from "../../components/public/InsuranceCategoryCarousel";
import PublicFAQ from "../../components/public/PublicFAQ";
import benefitsImage from "../../assets/imagenes/img familia.png";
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
            <PublicHeroCarousel />
          </div>
        </section>
        <section
          className="home-section home-benefits-feature"
          aria-labelledby="benefits-feature-title"
        >
          <div className="home-container home-benefits-feature__layout">
            <img
              src={benefitsImage}
              alt="Familia compartiendo en un espacio al aire libre"
            />
            <div>
              <p className="home-eyebrow">Una experiencia más clara</p>
              <h2 id="benefits-feature-title">Beneficios de SegurIA</h2>
              <p className="home-benefits-feature__intro">
                Una experiencia inteligente para comprender y gestionar la
                información de sus seguros con mayor claridad.
              </p>
              <div className="home-benefits-feature__items">
                <div>
                  <span aria-hidden="true">✓</span>
                  <h3>Comprensión de sus seguros</h3>
                  <p>
                    Consulte y comprenda las condiciones, coberturas y
                    exclusiones de sus pólizas mediante información más clara y
                    accesible.
                  </p>
                </div>
                <div>
                  <span aria-hidden="true">✓</span>
                  <h3>Información centralizada</h3>
                  <p>
                    Organice sus seguros, documentos y referencias importantes
                    en un mismo espacio.
                  </p>
                </div>
                <div>
                  <span aria-hidden="true">✓</span>
                  <h3>Orientación inteligente</h3>
                  <p>
                    Encuentre información relevante para resolver sus dudas y
                    comprender procedimientos relacionados con sus seguros.
                  </p>
                </div>
                <div>
                  <span aria-hidden="true">✓</span>
                  <h3>Seguimiento organizado</h3>
                  <p>
                    Mantenga un mejor control de sus gastos, reembolsos,
                    indemnizaciones y fechas importantes.
                  </p>
                </div>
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
            <InsuranceCategoryCarousel />
          </div>
        </section>
        <PublicFAQ />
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
                Tecnología al servicio de su tranquilidad
              </h2>
              <p>
                En SegurIA, la tecnología y la claridad se unen para ofrecer una
                experiencia centrada en las personas.
              </p>
            </div>
            <div className="home-trust__points">
              <p>
                <strong>Su información, bajo su control.</strong> Un espacio
                diseñado para respetar su privacidad y facilitar la gestión
                responsable.
              </p>
              <p>
                <strong>Inteligencia que simplifica.</strong> Tecnología
                orientada a transformar información compleja en explicaciones
                claras.
              </p>
              <p>
                <strong>Confianza en cada decisión.</strong> Confirme siempre
                las condiciones con su aseguradora antes de actuar.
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
              <h2 id="cta-title">
                Comprender sus seguros nunca debería ser complicado.
              </h2>
              <p>
                Descubra una nueva manera de organizar su información,
                comprender sus pólizas y tomar decisiones con mayor claridad.
              </p>
            </div>
            <a className="ds-button ds-button--secondary" href="#inicio">
              Explore SegurIA
            </a>
          </div>
        </section>
      </main>
    </PublicLayout>
  );
}
export default HomePage;
