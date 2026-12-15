import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Alert,
  Button,
  Card,
  FormField,
  Logo,
} from "../../components/design-system";
import PublicLink from "../../components/public/PublicLink";
import { ApiError } from "../../services/api";
import { resendVerification, verifyEmail } from "../../services/authService";
import { isVerificationToken } from "../../types/auth";

type VerificationState =
  "pending" | "invalid" | "activated" | "resend" | "resend-success";

function extractToken() {
  const fragment = window.location.hash.startsWith("#")
    ? window.location.hash.slice(1)
    : "";
  const token = new URLSearchParams(fragment).get("token") ?? "";
  if (fragment)
    window.history.replaceState(
      null,
      document.title,
      `${window.location.pathname}${window.location.search}`,
    );
  return isVerificationToken(token) ? token : null;
}

function ArrowIcon() {
  return (
    <svg
      aria-hidden="true"
      className="auth-back-icon"
      viewBox="0 0 24 24"
      fill="none"
    >
      <path d="M19 12H5m6-6-6 6 6 6" />
    </svg>
  );
}

function isTransientError(error: unknown) {
  return (
    error instanceof ApiError &&
    (error.status === 429 ||
      error.kind === "network" ||
      error.kind === "timeout")
  );
}

function publicError(error: unknown) {
  if (error instanceof ApiError && error.status === 429)
    return "Demasiados intentos. Intente nuevamente más tarde.";
  if (
    error instanceof ApiError &&
    (error.kind === "network" || error.kind === "timeout")
  )
    return "No pudimos conectar con el servicio. Intente nuevamente más tarde.";
  return "El enlace no está disponible. Solicite uno nuevo para continuar.";
}

function ResendForm({ onSuccess }: { onSuccess: () => void }) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const normalized = email.trim().toLowerCase();
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) ||
      normalized.length > 320
    ) {
      setError("Ingrese un correo electrónico válido.");
      return;
    }
    if (submitting) return;
    setSubmitting(true);
    void resendVerification(normalized)
      .then(onSuccess)
      .catch((requestError: unknown) => setError(publicError(requestError)))
      .finally(() => setSubmitting(false));
  }
  return (
    <Card className="auth-card auth-card--consolidated">
      <div className="auth-card__brand">
        <Logo />
      </div>
      <h1>Reenviar correo de verificación</h1>
      <p className="auth-lead">
        Ingrese su correo electrónico para solicitar un nuevo enlace de
        verificación.
      </p>
      <form className="auth-form" onSubmit={submit} noValidate>
        <FormField
          id="verification-resend-email"
          label="Correo electrónico"
          placeholder="nombre@ejemplo.com"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        {error && (
          <Alert tone="error" title="Revise el formulario">
            {error}
          </Alert>
        )}
        <Button type="submit" disabled={submitting}>
          {submitting ? "Procesando…" : "Solicitar reenvío"}
        </Button>
      </form>
      <PublicLink className="auth-link auth-home-link" to="/">
        <ArrowIcon />
        Volver al inicio
      </PublicLink>
    </Card>
  );
}

export default function EmailVerificationPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [token, setToken] = useState<string | null>(() => extractToken());
  const [state, setState] = useState<VerificationState>(() =>
    searchParams.get("resend") === "1"
      ? "resend"
      : token
        ? "pending"
        : "invalid",
  );
  const [error, setError] = useState("");
  const [verifying, setVerifying] = useState(false);

  function verify() {
    if (!token) {
      setState("invalid");
      return;
    }
    if (verifying) return;
    const currentToken = token;
    setToken(null);
    setError("");
    setVerifying(true);
    void verifyEmail(currentToken)
      .then(() => setState("activated"))
      .catch((requestError: unknown) => {
        setError(publicError(requestError));
        // Un fallo transitorio no consume el enlace: se conserva solo en memoria
        // para reintentar sin exigir un nuevo correo. El rechazo del servidor sí
        // invalida la acción y obliga a solicitar un enlace nuevo.
        if (isTransientError(requestError)) setToken(currentToken);
        else setState("invalid");
      })
      .finally(() => setVerifying(false));
  }

  if (state === "resend")
    return (
      <main className="auth-preview auth-functional">
        <section className="auth-preview__content">
          <ResendForm onSuccess={() => setState("resend-success")} />
        </section>
      </main>
    );
  if (state === "resend-success") {
    return (
      <main className="auth-preview auth-functional">
        <section className="auth-preview__content">
          <Card className="auth-card auth-card--centered auth-card--consolidated">
            <div className="auth-card__brand">
              <Logo />
            </div>
            <div
              className="auth-status-icon auth-status-icon--success"
              aria-hidden="true"
            >
              <svg viewBox="0 0 24 24" fill="none">
                <path d="m6.5 12.5 3.4 3.4 7.6-7.6" />
              </svg>
            </div>
            <h1>Solicitud de reenvío recibida</h1>
            <p className="auth-lead">
              Si corresponde, recibirá un nuevo enlace de verificación. Revise
              su bandeja de entrada y la carpeta de correo no deseado.
            </p>
            <Button type="button" onClick={() => navigate("/")}>
              Volver al inicio
            </Button>
          </Card>
        </section>
      </main>
    );
  }
  if (state === "activated") {
    return (
      <main className="auth-preview auth-functional">
        <section className="auth-preview__content">
          <Card className="auth-card auth-card--centered auth-card--consolidated">
            <div className="auth-card__brand">
              <Logo />
            </div>
            <div
              className="auth-status-icon auth-status-icon--success"
              aria-hidden="true"
            >
              <svg viewBox="0 0 24 24" fill="none">
                <path d="m6.5 12.5 3.4 3.4 7.6-7.6" />
              </svg>
            </div>
            <h1>Su cuenta está activa</h1>
            <p className="auth-lead">
              Su correo electrónico ha sido verificado correctamente. Ya puede
              continuar.
            </p>
            <Button type="button" onClick={() => navigate("/iniciar-sesion")}>
              Iniciar sesión
            </Button>
          </Card>
        </section>
      </main>
    );
  }
  if (state === "invalid") {
    return (
      <main className="auth-preview auth-functional">
        <section className="auth-preview__content">
          <Card className="auth-card auth-card--centered auth-card--consolidated">
            <div className="auth-card__brand">
              <Logo />
            </div>
            <div
              className="auth-status-icon auth-status-icon--error"
              aria-hidden="true"
            >
              <svg viewBox="0 0 24 24" fill="none">
                <path d="M12 5.5v7M12 16.5v.1" />
              </svg>
            </div>
            <h1>El enlace no está disponible</h1>
            <p className="auth-lead">
              Es posible que el enlace haya vencido o ya se haya utilizado.
              Solicite uno nuevo para continuar.
            </p>
            {error && <Alert tone="error">{error}</Alert>}
            <Button type="button" onClick={() => setState("resend")}>
              Solicitar un nuevo enlace
            </Button>
            <PublicLink className="auth-link auth-home-link" to="/">
              <ArrowIcon />
              Volver al inicio
            </PublicLink>
          </Card>
        </section>
      </main>
    );
  }
  return (
    <main className="auth-preview auth-functional">
      <section className="auth-preview__content">
        <Card className="auth-card auth-card--centered auth-card--consolidated">
          <div className="auth-card__brand">
            <Logo />
          </div>
          <div
            className="auth-status-icon auth-status-icon--mail"
            aria-hidden="true"
          >
            <svg viewBox="0 0 24 24" fill="none">
              <rect x="3.5" y="5.5" width="17" height="13" rx="2" />
              <path d="m4.5 7 7.5 6 7.5-6" />
            </svg>
          </div>
          <h1>Confirme su correo electrónico</h1>
          <p className="auth-lead">
            Confirme su dirección de correo electrónico para continuar con la
            activación de su cuenta.
          </p>
          {error && <Alert tone="error">{error}</Alert>}
          <div className="auth-actions auth-actions--stacked">
            <Button
              onClick={verify}
              disabled={!token || verifying}
              aria-busy={verifying}
            >
              {verifying ? "Verificando…" : "Verificar correo"}
            </Button>
            <Button variant="secondary" onClick={() => setState("resend")}>
              Solicitar un nuevo enlace
            </Button>
          </div>
        </Card>
      </section>
    </main>
  );
}
