import { useEffect, useRef, useState, type FormEvent } from "react";
import { Alert, Button, Card, FormField } from "../../components/design-system";
import {
  AuthBrand,
  AuthShell,
  BackLink,
  StatusIcon,
} from "../../components/auth/AuthParts";
import { describeApiError } from "../../services/apiErrors";
import {
  normalizeEmail,
  requestPasswordReset,
} from "../../services/authService";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function RecoverPasswordPage() {
  const [email, setEmail] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const submittingRef = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current) return;
    const normalized = normalizeEmail(email);
    setError("");
    if (!EMAIL_PATTERN.test(normalized) || normalized.length > 320) {
      setFieldError("Ingrese un correo electrónico válido.");
      return;
    }
    setFieldError("");
    submittingRef.current = true;
    setSubmitting(true);
    try {
      await requestPasswordReset(normalized);
      if (mounted.current) setAccepted(true);
    } catch (requestError) {
      if (mounted.current)
        setError(
          describeApiError(
            requestError,
            "No pudimos procesar la solicitud. Intente nuevamente más tarde.",
          ),
        );
    } finally {
      submittingRef.current = false;
      if (mounted.current) setSubmitting(false);
    }
  }

  if (accepted)
    return (
      <AuthShell>
        <Card className="auth-card auth-card--centered auth-card--consolidated">
          <AuthBrand />
          <StatusIcon kind="mail" />
          <h1>Revise su correo electrónico</h1>
          <p className="auth-lead" role="status">
            Si existe una cuenta que puede recuperar su contraseña con este
            correo electrónico, recibirá las instrucciones correspondientes.
          </p>
          <p className="auth-footnote">
            Revise también la carpeta de correo no deseado. El enlace tiene una
            vigencia limitada.
          </p>
          <BackLink to="/iniciar-sesion">Volver a iniciar sesión</BackLink>
        </Card>
      </AuthShell>
    );

  return (
    <AuthShell>
      <Card className="auth-card auth-card--consolidated">
        <AuthBrand />
        <div className="auth-card__heading">
          <h1>Recuperar contraseña</h1>
          <p className="auth-lead">
            Ingrese el correo electrónico asociado a su cuenta y le enviaremos
            un enlace seguro para restablecer su contraseña.
          </p>
        </div>
        <form className="auth-form" onSubmit={(e) => void submit(e)} noValidate>
          <FormField
            id="recover-email"
            label="Correo electrónico"
            placeholder="nombre@ejemplo.com"
            type="email"
            autoComplete="email"
            value={email}
            error={fieldError}
            disabled={submitting}
            onChange={(event) => setEmail(event.target.value)}
          />
          {error && <Alert tone="error">{error}</Alert>}
          <Button
            type="submit"
            className="auth-register-primary"
            loading={submitting}
            aria-busy={submitting}
          >
            {submitting ? "Enviando…" : "Enviar enlace de recuperación"}
          </Button>
        </form>
        <BackLink to="/iniciar-sesion">Volver a iniciar sesión</BackLink>
      </Card>
    </AuthShell>
  );
}
