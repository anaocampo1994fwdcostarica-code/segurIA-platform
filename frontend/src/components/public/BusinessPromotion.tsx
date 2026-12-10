import businessImage from "../../assets/imagenes/img seguridad.png";
import PublicLink from "./PublicLink";

const benefits = [
  "Mejorar la experiencia digital de sus clientes.",
  "Impulsar el autoservicio inteligente.",
  "Centralizar información relevante sobre seguros.",
  "Facilitar la comprensión de pólizas.",
  "Fortalecer la relación con sus asegurados.",
];

function BusinessPromotion() {
  return (
    <section
      className="business-promotion"
      aria-labelledby="business-promotion-title"
    >
      <div className="home-container business-promotion__card">
        <div className="business-promotion__content">
          <p className="home-eyebrow home-eyebrow--light">SegurIA Business</p>
          <h2 id="business-promotion-title">
            Lleve la inteligencia de <span>SegurIA</span> a su aseguradora o
            correduría.
          </h2>
          <p>
            Una plataforma inteligente diseñada para ayudar a sus clientes a
            comprender, organizar y consultar la información de sus seguros con
            mayor claridad.
          </p>
          <h3>Descubra lo que SegurIA puede aportar a su organización:</h3>
          <ul>
            {benefits.map((benefit) => (
              <li key={benefit}>{benefit}</li>
            ))}
          </ul>
          <PublicLink
            className="ds-button ds-button--secondary"
            to="/soluciones-empresariales"
          >
            Más información
          </PublicLink>
        </div>
        <div className="business-promotion__visual">
          <img
            src={businessImage}
            alt="Profesional utilizando SegurIA en una computadora portátil"
          />
        </div>
      </div>
    </section>
  );
}

export default BusinessPromotion;
