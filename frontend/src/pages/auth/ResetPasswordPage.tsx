import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Alert, Button, Card } from "../../components/design-system";
import {
  AuthBrand,
  AuthShell,
  BackLink,
  PasswordField,
  StatusIcon,
} from "../../components/auth/AuthParts";
import { useAuth } from "../../auth/useAuth";
import { ApiError } from "../../services/api";
import { describeApiError, errorCategory } from "../../services/apiErrors";
import { resetPassword } from "../../services/authService";
import { isResetToken } from "../../types/auth";

type View = "form" | "success" | "invalid" | "uncertain";

// El token viaja en el fragmento (#token=...). Se lee una vez y el fragmento se elimina de
// inmediato del historial; después solo vive en la memoria del componente.
function extractToken(): string | null {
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
  return isResetToken(token) ? token : null;
}

const MIN = 15;
const MAX = 64;
const MAX_BYTES = 72;

function validate(password: string, confirmation: string) {
  const problems: { password?: string; confirmation?: string } = {};
  if (password.length < MIN || password.length > MAX)
    problems.password = `Utilice una contraseña de entre ${MIN} y ${MAX} caracteres.`;
  else if (new TextEncoder().encode(password).length > MAX_BYTES)
    problems.password = "La contraseña supera el límite de 72 bytes UTF-8.";
  if (password !== confirmation)
    problems.confirmation = "La confirmación de contraseña no coincide.";
  return problems;
}

export default function ResetPasswordPage() {
  const { clearLocalState } = useAuth();
  const [token, setToken] = useState<string | null>(() => extractToken());
  const [view, setView] = useState<View>(() => (token ? "form" : "invalid"));
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    password?: string;
    confirmation?: string;
  }>({});
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function submit(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (submittingRef.current || !token) return;
    const problems = validate(password, confirmation);
    setFieldErrors(problems);
    setError("");
    if (problems.password || problems.confirmation) return;

    submittingRef.current = true;
    setSubmitting(true);
    try {
      // La confirmación nunca se envía al backend.
      await resetPassword(token, password);
      if (!mounted.current) return;
      setToken(null);
      setPassword("");
      setConfirmation("");
      // Todas las sesiones fueron cerradas por el servidor: se olvida el estado local.
      clearLocalState();
      setView("success");
    } catch (requestError) {
      if (!mounted.current) return;
      const category = errorCategory(requestError);
      const code = requestError instanceof ApiError ? requestError.code : null;
      if (category === "validation" && code === "INVALID_RESET_TOKEN") {
        // Rechazo definitivo: el token ya no sirve.
        setToken(null);
        setPassword("");
        setConfirmation("");
        setView("invalid");
      } else if (category === "timeout" || category === "network") {
        // Resultado incierto: pudo completarse. Se conserva el token solo en memoria
        // para un reintento explícito; nunca se reintenta automáticamente.
        setView("uncertain");
      } else {
        // Validación de política, 429, 503 u otro error transitorio: el token se conserva.
        setError(
          describeApiError(
            requestError,
            "No pudimos restablecer la contraseña. Intente nuevamente.",
          ),
        );
      }
    } finally {
      submittingRef.current = false;
      if (mounted.current) setSubmitting(false);
    }
  }

  if (view === "success")
    return (
      <AuthShell>
        <Card className="auth-card auth-card--centered auth-card--consolidated">
          <AuthBrand />
          <StatusIcon kind="success" />
          <h1>Su contraseña fue actualizada</h1>
          <p className="auth-lead" role="status">
            Por seguridad, cerramos las sesiones anteriores. Inicie sesión con
            su nueva contraseña.
          </p>
          <Link
            className="ds-button ds-button--primary ds-button--md auth-register-primary auth-button-link"
            to="/iniciar-sesion"
          >
            Iniciar sesión
          </Link>
        </Card>
      </AuthShell>
    );

  if (view === "invalid")
    return (
      <AuthShell>
        <Card className="auth-card auth-card--centered auth-card--consolidated">
          <AuthBrand />
          <StatusIcon kind="error" />
          <h1>El enlace no está disponible</h1>
          <p className="auth-lead">
            Es posible que el enlace haya vencido o ya se haya utilizado.
            Solicite uno nuevo para continuar.
          </p>
          <Link
            className="ds-button ds-button--primary ds-button--md auth-register-primary auth-button-link"
            to="/recuperar-contrasena"
          >
            Solicitar un nuevo enlace
          </Link>
          <BackLink to="/iniciar-sesion">Volver a iniciar sesión</BackLink>
        </Card>
      </AuthShell>
    );

  if (view === "uncertain")
    return (
      <AuthShell>
        <Card className="auth-card auth-card--centered auth-card--consolidated">
          <AuthBrand />
          <StatusIcon kind="error" />
          <h1>No pudimos confirmar el cambio</h1>
          <p className="auth-lead" role="status">
            La conexión se interrumpió y es posible que su contraseña ya haya
            sido actualizada. Puede intentar iniciar sesión con la nueva
            contraseña o repetir el cambio.
          </p>
          <Link
            className="ds-button ds-button--primary ds-button--md auth-register-primary auth-button-link"
            to="/iniciar-sesion"
          >
            Iniciar sesión
          </Link>
          <Button
            type="button"
            variant="secondary"
            className="auth-register-primary"
            disabled={!token}
            onClick={() => setView("form")}
          >
            Volver a intentarlo
          </Button>
          <Link className="auth-link auth-home-link" to="/recuperar-contrasena">
            Solicitar un nuevo enlace
          </Link>
        </Card>
      </AuthShell>
    );

  return (
    <AuthShell>
      <Card className="auth-card auth-card--consolidated">
        <AuthBrand />
        <div className="auth-card__heading">
          <h1>Restablecer contraseña</h1>
          <p className="auth-lead">
            Cree una nueva contraseña para su cuenta de SegurIA.
          </p>
        </div>
        <form className="auth-form" onSubmit={(e) => void submit(e)} noValidate>
          <PasswordField
            id="reset-password"
            label="Nueva contraseña"
            placeholder="Mínimo 15 caracteres"
            autoComplete="new-password"
            value={password}
            error={fieldErrors.password}
            hint="Entre 15 y 64 caracteres. Evite contraseñas comunes o repetitivas."
            disabled={submitting}
            onChange={setPassword}
          />
          <PasswordField
            id="reset-confirmation"
            label="Confirmar contraseña"
            toggleNoun="confirmación"
            placeholder="Repita su contraseña"
            autoComplete="new-password"
            value={confirmation}
            error={fieldErrors.confirmation}
            disabled={submitting}
            onChange={setConfirmation}
          />
          {error && <Alert tone="error">{error}</Alert>}
          <Button
            type="submit"
            className="auth-register-primary"
            loading={submitting}
            aria-busy={submitting}
          >
            {submitting ? "Restableciendo…" : "Restablecer contraseña"}
          </Button>
        </form>
        <BackLink to="/iniciar-sesion">Volver a iniciar sesión</BackLink>
      </Card>
    </AuthShell>
  );
}
