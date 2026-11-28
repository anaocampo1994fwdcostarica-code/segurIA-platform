import { Link } from "react-router-dom";

function NotFoundPage() {
  return (
    <main className="page">
      <section className="card" aria-labelledby="not-found-title">
        <h1 id="not-found-title" className="card__title">
          Página no encontrada
        </h1>
        <p>La dirección que buscas no existe.</p>
        <Link className="button" to="/">
          Volver al inicio
        </Link>
      </section>
    </main>
  );
}

export default NotFoundPage;
