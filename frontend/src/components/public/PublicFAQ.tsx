import { useState } from "react";
import { usePublicCatalog } from "../../hooks/usePublicCatalog";
import { Button } from "../design-system";
function PublicFAQ() {
  const [open, setOpen] = useState(0);
  const { items, failed, retry } = usePublicCatalog("public_faq");
  return (
    <section className="home-section public-faq" aria-labelledby="faq-title">
      <div className="home-container">
        <p className="home-eyebrow">Conozca más sobre SegurIA</p>
        <h2 id="faq-title">Preguntas frecuentes</h2>
        {failed && (
          <div role="alert">
            <p>No pudimos cargar las preguntas frecuentes.</p>
            <Button type="button" variant="secondary" onClick={retry}>
              Reintentar
            </Button>
          </div>
        )}
        {!failed && items === null && (
          <p role="status">Cargando preguntas frecuentes…</p>
        )}
        {items?.length === 0 && (
          <p>Aún no hay preguntas frecuentes publicadas.</p>
        )}
        <div className="public-faq__list">
          {items?.map(({ code, label, value }, i) => (
            <div key={code} className="public-faq__item">
              <button
                type="button"
                aria-expanded={open === i}
                aria-controls={`faq-${i}`}
                onClick={() => setOpen(open === i ? -1 : i)}
              >
                <span>{label}</span>
                <span aria-hidden="true">{open === i ? "−" : "+"}</span>
              </button>
              <div id={`faq-${i}`} hidden={open !== i}>
                {value}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
export default PublicFAQ;
