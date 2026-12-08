import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { Alert, Button, Card, FormField } from "../../components/design-system";
import {
  AuthBrand,
  AuthShell,
  BackLink,
  PasswordField,
} from "../../components/auth/AuthParts";
import { useAuth } from "../../auth/useAuth";
import { postLoginPath } from "../../auth/postLoginPath";
import { describeApiError, errorCategory } from "../../services/apiErrors";
import { normalizeEmail } from "../../services/authService";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function LoginPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: unknown } | null)?.from;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string;
    password?: string;
  }>({});
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [retryingLogout, setRetryingLogout] = useState(false);
  const submittingRef = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  if (auth.status === "authenticated")
    return <Navigate to={postLoginPath(from, auth.user?.role)} replace />;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current) return;
    const normalized = normalizeEmail(email);
    const problems: { email?: string; password?: string } = {};
    if (!EMAIL_PATTERN.test(normalized) || normalized.length > 320)
      problems.email = "Ingrese un correo electrónico válido.";
    if (password.length === 0) problems.password = "Ingrese su contraseña.";
    setFieldErrors(problems);
    setError("");
    if (problems.email || problems.password) return;

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const { role } = await auth.login(normalized, password);
      if (mounted.current)
        navigate(postLoginPath(from, role), { replace: true });
    } catch (loginError) {
      if (!mounted.current) return;
      setError(
        errorCategory(loginError) === "unauthorized"
          ? "Correo electrónico o contraseña incorrectos."
          : describeApiError(
              loginError,
              "No pudimos iniciar sesión. Intente nuevamente.",
            ),
      );
    } finally {
      submittingRef.current = false;
      if (mounted.current) setSubmitting(false);
    }
  }

  async function retryLogout() {
    setRetryingLogout(true);
    try {
      await auth.retryLogout();
    } finally {
      if (mounted.current) setRetryingLogout(false);
    }
  }

  return (
    <AuthShell>
      <Card className="auth-card auth-card--consolidated">
        <AuthBrand />
        <div className="auth-card__heading">
          <h1>Iniciar sesión</h1>
          <p className="auth-lead">
            Acceda a su cuenta para continuar con sus seguros.
          </p>
        </div>
        {auth.status === "uncertain" && (
          <Alert tone="warning">
            No pudimos confirmar el estado de su sesión. Por seguridad, inicie
            sesión nuevamente.
          </Alert>
        )}
        {auth.notice === "expired" && (
          <Alert tone="info">
            Su sesión expiró. Inicie sesión nuevamente para continuar.
          </Alert>
        )}
        {auth.notice === "locks-unavailable" && (
          <Alert tone="info">
            Este navegador no permite recuperar su sesión de forma segura.
            Inicie sesión nuevamente.
          </Alert>
        )}
        {auth.notice === "logout-unconfirmed" && (
          <div className="auth-functional-error">
            <Alert tone="warning">
              No pudimos confirmar el cierre de su sesión en el servidor. Es
              posible que siga activa en este dispositivo.
            </Alert>
            <Button
              type="button"
              variant="secondary"
              loading={retryingLogout}
              onClick={() => void retryLogout()}
            >
              Reintentar el cierre de sesión
            </Button>
          </div>
        )}
        <form className="auth-form" onSubmit={(e) => void submit(e)} noValidate>
          <FormField
            id="login-email"
            label="Correo electrónico"
            placeholder="nombre@ejemplo.com"
            type="email"
            autoComplete="email"
            value={email}
            error={fieldErrors.email}
            disabled={submitting}
            onChange={(event) => setEmail(event.target.value)}
          />
          <PasswordField
            id="login-password"
            label="Contraseña"
            placeholder="Ingrese su contraseña"
            autoComplete="current-password"
            value={password}
            error={fieldErrors.password}
            disabled={submitting}
            onChange={setPassword}
          />
          <Link
            className="auth-link auth-forgot-link"
            to="/recuperar-contrasena"
          >
            ¿Olvidó su contraseña?
          </Link>
          {error && <Alert tone="error">{error}</Alert>}
          <Button
            type="submit"
            className="auth-register-primary"
            loading={submitting}
            aria-busy={submitting}
          >
            {submitting ? "Iniciando sesión…" : "Iniciar sesión"}
          </Button>
        </form>
        <p className="auth-footnote auth-footnote--center">
          ¿No tiene cuenta?{" "}
          <Link className="auth-link" to="/registro">
            Cree su cuenta
          </Link>
        </p>
        <BackLink to="/">Volver al inicio</BackLink>
      </Card>
    </AuthShell>
  );
}
