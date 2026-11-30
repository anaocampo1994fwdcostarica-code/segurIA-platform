import { Link } from "react-router-dom";

// Se muestra en cualquier portal privado mientras no exista autenticación.
function AccessRestrictedPage() {
  return (
    <main className="page">
      <section className="card" aria-labelledby="restricted-title">
        <h1 id="restricted-title" className="card__title">
          Acceso restringido
        </h1>
        <p>
          Esta sección requiere iniciar sesión. El inicio de sesión todavía no
          está disponible.
        </p>
        <Link className="button" to="/">
          Volver al inicio
        </Link>
      </section>
    </main>
  );
}

export default AccessRestrictedPage;
