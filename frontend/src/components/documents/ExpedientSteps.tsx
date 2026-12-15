const STEPS = [
  "Cargue sus documentos",
  "Seleccione y ordene las páginas",
  "Unifíquelos en un solo PDF",
  "Descargue su PDF o prepare un correo",
  "Si lo desea, asócielo a un reembolso",
];

export default function ExpedientSteps() {
  return (
    <section className="dl-card dl-steps" aria-labelledby="dl-steps-title">
      <h2 id="dl-steps-title">Organización del expediente</h2>
      <ol>
        {STEPS.map((step, index) => (
          <li key={step}>
            <span className="dl-steps__number" aria-hidden="true">
              {index + 1}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
