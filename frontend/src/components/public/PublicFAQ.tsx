import { useState } from "react";
const questions = [
  [
    "¿Qué es SegurIA?",
    "SegurIA es una plataforma de autoservicio inteligente diseñada para ayudar a las personas aseguradas a comprender, organizar y consultar la información de sus seguros.",
  ],
  [
    "¿SegurIA es una compañía aseguradora?",
    "No. SegurIA no comercializa seguros, emite pólizas ni sustituye a su compañía aseguradora. Su propósito es facilitar la comprensión y organización de la información.",
  ],
  [
    "¿Qué tipos de seguros contempla SegurIA?",
    "La plataforma contempla cinco categorías: seguro médico, automóvil, vida, viaje y hogar.",
  ],
  [
    "¿La inteligencia artificial puede confirmar mis coberturas?",
    "No. La inteligencia artificial proporciona orientación basada en la información disponible. Las condiciones y coberturas deben confirmarse con su aseguradora.",
  ],
  [
    "¿Cómo se protege mi información personal?",
    "SegurIA se desarrolla bajo principios de privacidad y seguridad por diseño. Durante la etapa actual de desarrollo y demostración se utilizan solo datos sintéticos.",
  ],
] as const;
function PublicFAQ() {
  const [open, setOpen] = useState(0);
  return (
    <section className="home-section public-faq" aria-labelledby="faq-title">
      <div className="home-container">
        <p className="home-eyebrow">Conozca más sobre SegurIA</p>
        <h2 id="faq-title">Preguntas frecuentes</h2>
        <div className="public-faq__list">
          {questions.map(([q, a], i) => (
            <div key={q} className="public-faq__item">
              <button
                type="button"
                aria-expanded={open === i}
                aria-controls={`faq-${i}`}
                onClick={() => setOpen(open === i ? -1 : i)}
              >
                <span>{q}</span>
                <span aria-hidden="true">{open === i ? "−" : "+"}</span>
              </button>
              <div id={`faq-${i}`} hidden={open !== i}>
                {a}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
export default PublicFAQ;
