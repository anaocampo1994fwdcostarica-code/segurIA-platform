import { Link, useParams } from "react-router-dom";
import PublicIcon from "../../components/public/PublicIcon";
import PublicLayout from "../../components/public/PublicLayout";
import { insuranceCategories } from "../../data/insuranceCategories";

function InsuranceInformationPage() {
  const { slug } = useParams();
  const category =
    insuranceCategories.find((item) => item.slug === slug) ??
    insuranceCategories[0]!;
  return (
    <PublicLayout>
      <main id="contenido" tabIndex={-1}>
        <section
          className="insurance-detail__hero"
          style={{
            backgroundImage: `linear-gradient(90deg, rgb(4 38 70 / .94), rgb(4 38 70 / .3)), url("${category.image}")`,
          }}
        >
          <div className="home-container">
            <PublicIcon name={category.icon} className="home-category__icon" />
            <p className="home-eyebrow home-eyebrow--light">
              Información pública orientativa
            </p>
            <h1>{`Seguro ${category.title.toLowerCase()}`}</h1>
            <p>{category.description}</p>
          </div>
        </section>
        <section className="home-section">
          <div className="home-container insurance-detail">
            <div>
              <h2>Qué conviene comprender</h2>
              <p>
                La información de cada póliza depende de la aseguradora y de las
                condiciones contratadas. Estos conceptos sirven como guía para
                consultar su documentación.
              </p>
              <ul>
                {category.concepts.map((concept) => (
                  <li key={concept}>{concept}</li>
                ))}
              </ul>
            </div>
            <div className="insurance-detail__notice">
              <h2>Orientación responsable</h2>
              <p>
                SegurIA podrá ayudarle a organizar y comprender información
                sintética dentro del alcance disponible. No confirma coberturas
                ni sustituye la consulta con su aseguradora.
              </p>
              <Link className="ds-button ds-button--primary" to="/">
                Volver al inicio
              </Link>
            </div>
          </div>
        </section>
        <section className="home-section home-section--tinted">
          <div className="home-container">
            <h2>Explore otras categorías</h2>
            <nav
              className="insurance-detail__nav"
              aria-label="Otras categorías"
            >
              {insuranceCategories.map((item) => (
                <Link key={item.slug} to={`/seguros/${item.slug}`}>
                  {item.title}
                </Link>
              ))}
            </nav>
          </div>
        </section>
      </main>
    </PublicLayout>
  );
}
export default InsuranceInformationPage;
