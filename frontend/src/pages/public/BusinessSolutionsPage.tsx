import PublicLayout from "../../components/public/PublicLayout";
import PublicLink from "../../components/public/PublicLink";
import { Button } from "../../components/design-system";
import { usePublicCatalog } from "../../hooks/usePublicCatalog";

const sections = [
  [
    "Soluciones para aseguradoras",
    "Presente información de productos, coberturas y procesos de forma más clara para sus asegurados.",
  ],
  [
    "Propuesta para corredurías",
    "Organice referencias de distintas pólizas y facilite una experiencia de consulta coherente para sus clientes.",
  ],
  [
    "Beneficios empresariales",
    "Mejore la orientación digital, centralice contenidos institucionales y fortalezca la relación con las personas aseguradas.",
  ],
  [
    "Capacidades de inteligencia artificial",
    "Explore capacidades previstas para explicar información compleja y orientar consultas con límites explícitos y trazabilidad.",
  ],
  [
    "Gestión de información institucional",
    "Administre contenidos de seguros, guías y referencias en una experiencia ordenada y comprensible.",
  ],
  [
    "Seguridad y privacidad",
    "El tratamiento de datos reales requiere validaciones jurídicas, contractuales, técnicas y operativas. Durante el desarrollo se utilizan datos sintéticos.",
  ],
] as const;

/** Enlace según el dato publicado: correo, sitio web o teléfono. */
function contactHref(value: string) {
  if (/^https?:\/\//i.test(value)) return value;
  if (value.includes("@")) return `mailto:${value}`;
  const phone = value.replace(/[^\d+]/g, "");
  return phone.length >= 4 ? `tel:${phone}` : null;
}

function BusinessContact() {
  const { items, failed, retry } = usePublicCatalog("public_contact");
  if (failed)
    return (
      <div role="alert">
        <p>No pudimos cargar el contacto comercial.</p>
        <Button type="button" variant="secondary" onClick={retry}>
          Reintentar
        </Button>
      </div>
    );
  if (items === null) return <p role="status">Cargando contacto…</p>;
  if (items.length === 0)
    return <p>Aún no hay un medio de contacto publicado.</p>;
  const href = contactHref(items[0]!.value ?? "");
  return (
    <>
      {items.map((item) => (
        <p key={item.code}>
          <strong>
            {item.label}: {item.value}
          </strong>
        </p>
      ))}
      {href && (
        <a className="ds-button ds-button--primary" href={href}>
          Contactar
        </a>
      )}
    </>
  );
}

function BusinessSolutionsPage() {
  return (
    <PublicLayout>
      <main id="contenido" tabIndex={-1} className="business-page">
        <section
          className="business-page__hero"
          aria-labelledby="business-title"
        >
          <div className="home-container">
            <PublicLink className="business-page__back" to="/">
              <span aria-hidden="true">←</span> Volver a SegurIA
            </PublicLink>
            <p className="home-eyebrow home-eyebrow--light">SegurIA Business</p>
            <h1 id="business-title">
              Una experiencia más clara para sus asegurados.
            </h1>
            <p>
              Conozca una propuesta tecnológica para organizar, consultar y
              comprender información de seguros.
            </p>
          </div>
        </section>
        <section
          className="home-section"
          aria-labelledby="business-intro-title"
        >
          <div className="home-container business-page__intro">
            <p className="home-eyebrow">Una propuesta para organizaciones</p>
            <h2 id="business-intro-title">
              SegurIA Business acompaña la transformación digital de
              aseguradoras y corredurías.
            </h2>
            <p>
              La propuesta está orientada a mejorar la claridad de la
              información y la experiencia de consulta, sin sustituir a la
              aseguradora ni ofrecer contratación automática.
            </p>
          </div>
        </section>
        <section
          className="home-section business-page__grid"
          aria-label="Soluciones empresariales"
        >
          <div className="home-container">
            <div className="business-page__cards">
              {sections.map(([title, text]) => (
                <article key={title}>
                  <h2>{title}</h2>
                  <p>{text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>
        <section
          className="home-section business-page__contact"
          aria-labelledby="business-contact-title"
        >
          <div className="home-container">
            <p className="home-eyebrow">Conversemos</p>
            <h2 id="business-contact-title">
              ¿Desea implementar SegurIA en su organización?
            </h2>
            <p>
              Conozca nuestra propuesta tecnológica y explore las posibilidades
              de incorporar SegurIA a su estrategia digital.
            </p>
            <BusinessContact />
          </div>
        </section>
      </main>
    </PublicLayout>
  );
}

export default BusinessSolutionsPage;
