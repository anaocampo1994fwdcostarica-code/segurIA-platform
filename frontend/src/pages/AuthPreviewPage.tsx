import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Alert,
  Button,
  Card,
  FormField,
  Logo,
} from "../components/design-system";
import AccountCard from "../components/auth/AccountCard";

type PreviewView =
  | "register"
  | "documents"
  | "register-success"
  | "verify"
  | "activated"
  | "invalid"
  | "resend"
  | "resend-success"
  | "unavailable"
  | "account";

const views: Array<{ id: PreviewView; label: string }> = [
  { id: "register", label: "Registro" },
  { id: "documents", label: "Documentos" },
  { id: "register-success", label: "Registro recibido" },
  { id: "verify", label: "Verificación" },
  { id: "activated", label: "Cuenta activada" },
  { id: "invalid", label: "Enlace inválido" },
  { id: "resend", label: "Reenvío" },
  { id: "resend-success", label: "Reenvío recibido" },
  { id: "unavailable", label: "Servicio no disponible" },
  { id: "account", label: "Mi cuenta (datos sintéticos)" },
];

const syntheticDocument =
  "DOCUMENTOS SINTÉTICOS DE PRUEBA — SIN VALIDEZ JURÍDICA";

function toView(value: string | null): PreviewView {
  return views.some((view) => view.id === value)
    ? (value as PreviewView)
    : "register";
}

function PreviewNav({
  view,
  onChange,
}: {
  view: PreviewView;
  onChange: (next: PreviewView) => void;
}) {
  return (
    <nav className="auth-preview__nav" aria-label="Estados de previsualización">
      <label className="auth-preview__nav-label" htmlFor="auth-preview-state">
        Vista de desarrollo
      </label>
      <select
        className="auth-preview__nav-select"
        id="auth-preview-state"
        onChange={(event) => onChange(event.target.value as PreviewView)}
        value={view}
      >
        {views.map((item) => (
          <option key={item.id} value={item.id}>
            {item.label}
          </option>
        ))}
      </select>
    </nav>
  );
}

function EyeIcon({ hidden }: { hidden: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className="auth-eye-icon"
      viewBox="0 0 24 24"
      fill="none"
    >
      {hidden ? (
        <>
          <path
            d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8"
            stroke="currentColor"
            strokeLinecap="round"
            strokeWidth="1.8"
          />
          <path
            d="M9.9 5.2A10.8 10.8 0 0 1 12 5c5.2 0 8.8 4.8 9.7 7-.3.8-1.1 2.3-2.6 3.8M6.2 6.2C4.5 7.4 3.4 9 2.3 12c.6 1.6 2.5 4.4 6.1 6.1"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.8"
          />
        </>
      ) : (
        <>
          <path
            d="M2.3 12C3.2 9.2 6.8 5 12 5s8.8 4.2 9.7 7c-.9 2.8-4.5 7-9.7 7s-8.8-4.2-9.7-7Z"
            stroke="currentColor"
            strokeLinejoin="round"
            strokeWidth="1.8"
          />
          <circle
            cx="12"
            cy="12"
            r="2.5"
            stroke="currentColor"
            strokeWidth="1.8"
          />
        </>
      )}
    </svg>
  );
}

function StatusIcon({
  kind,
}: {
  kind: "success" | "error" | "mail" | "mail-success" | "info";
}) {
  return (
    <div
      className={`auth-status-icon auth-status-icon--${kind}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" fill="none">
        {kind === "mail" || kind === "mail-success" ? (
          <>
            <rect x="3.5" y="5.5" width="17" height="13" rx="2" />
            <path d="m4.5 7 7.5 6 7.5-6" />
            {kind === "mail-success" && <path d="m8 14 2 2 4-4" />}
          </>
        ) : kind === "error" ? (
          <>
            <path d="M12 5.5v7" />
            <path d="M12 16.5v.1" />
          </>
        ) : (
          <path d="m6.5 12.5 3.4 3.4 7.6-7.6" />
        )}
      </svg>
    </div>
  );
}

function BackArrowIcon() {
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

function LegalDocuments({ onBack }: { onBack: () => void }) {
  const [selectedDocument, setSelectedDocument] = useState<
    "terms" | "privacy" | null
  >(null);
  const documentDetails =
    selectedDocument === "terms"
      ? {
          title: "Términos y condiciones",
          body: "Contenido sintético de prueba para revisar la lectura del documento. La versión jurídica definitiva se incorporará únicamente después de su validación correspondiente.",
        }
      : {
          title: "Aviso de privacidad",
          body: "Contenido sintético de prueba para revisar la lectura del documento. La versión jurídica definitiva se incorporará únicamente después de su validación correspondiente.",
        };

  return (
    <>
      <Card className="auth-card auth-card--documents">
        <div className="auth-card__brand">
          <Logo />
        </div>
        <div className="auth-card__heading">
          <h1>Documentos legales</h1>
          <p className="auth-lead">
            Consulte la información antes de crear su cuenta.
          </p>
        </div>
        <div className="auth-synthetic-note">{syntheticDocument}</div>
        <div className="auth-document-list">
          <article>
            <div className="auth-document-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none">
                <path d="M6 3.5h8l4 4v13H6z" />
                <path d="M14 3.5v4h4M9 12h6m-6 3h6" />
              </svg>
            </div>
            <h2>Términos y condiciones</h2>
            <p>Condiciones de uso de SegurIA.</p>
            <button
              className="auth-text-button"
              onClick={() => setSelectedDocument("terms")}
              type="button"
            >
              Consultar documento
            </button>
          </article>
          <article>
            <div className="auth-document-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none">
                <path d="M12 3.5 19 6v5.1c0 4.5-2.7 7.7-7 9.4-4.3-1.7-7-4.9-7-9.4V6l7-2.5Z" />
                <path d="m8.8 12.2 2.1 2.1 4.4-4.4" />
              </svg>
            </div>
            <h2>Aviso de privacidad</h2>
            <p>Tratamiento y protección de datos.</p>
            <button
              className="auth-text-button"
              onClick={() => setSelectedDocument("privacy")}
              type="button"
            >
              Consultar documento
            </button>
          </article>
        </div>
        <Button onClick={onBack}>
          <span aria-hidden="true" className="auth-back-icon">
            ←
          </span>
          Volver al registro
        </Button>
      </Card>
      {selectedDocument && (
        <div className="auth-dialog-backdrop">
          <section
            aria-labelledby="auth-document-dialog-title"
            aria-modal="true"
            className="auth-dialog"
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setSelectedDocument(null);
              }
            }}
            role="dialog"
            tabIndex={-1}
          >
            <div className="auth-dialog__header">
              <h2 id="auth-document-dialog-title">{documentDetails.title}</h2>
              <button
                aria-label="Cerrar documento"
                autoFocus
                className="auth-dialog__close"
                onClick={() => setSelectedDocument(null)}
                type="button"
              >
                ×
              </button>
            </div>
            <div className="auth-dialog__body">
              <div className="auth-synthetic-note">{syntheticDocument}</div>
              <p>{documentDetails.body}</p>
              <p>
                Esta consulta no marca casillas ni modifica las decisiones del
                formulario.
              </p>
            </div>
          </section>
        </div>
      )}
    </>
  );
}

function RegistrationForm({
  onSuccess,
  onDocuments,
}: {
  onSuccess: () => void;
  onDocuments: () => void;
}) {
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [acceptedPrivacy, setAcceptedPrivacy] = useState(false);
  const [error, setError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!acceptedTerms || !acceptedPrivacy) {
      setError(
        "Revise las decisiones legales obligatorias antes de continuar.",
      );
      return;
    }
    if (password.length < 15 || password.length > 64) {
      setError("Utilice una contraseña de entre 15 y 64 caracteres.");
      return;
    }
    if (new TextEncoder().encode(password).length > 72) {
      setError("La contraseña supera el límite de 72 bytes UTF-8.");
      return;
    }
    if (password !== passwordConfirmation) {
      setError("La confirmación de contraseña no coincide.");
      return;
    }
    setError("");
    onSuccess();
  }

  return (
    <Card className="auth-card">
      <div className="auth-card__brand">
        <Logo />
      </div>
      <div className="auth-card__heading">
        <h1>Cree su cuenta</h1>
        <p className="auth-lead">Comience a gestionar sus seguros.</p>
      </div>
      <form className="auth-form" onSubmit={submit} noValidate>
        <FormField
          autoComplete="name"
          id="preview-full-name"
          label="Nombre completo"
          placeholder="Ej. Valeria Solís Castro"
        />
        <FormField
          autoComplete="email"
          id="preview-email"
          label="Correo electrónico"
          placeholder="nombre@ejemplo.com"
          type="email"
        />
        <div className="auth-password-row">
          <div className="auth-password-field">
            <FormField
              autoComplete="new-password"
              id="preview-password"
              label="Contraseña"
              placeholder="Mínimo 15 caracteres"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <button
              className="auth-inline-button"
              onClick={() => setShowPassword((current) => !current)}
              type="button"
            >
              <EyeIcon hidden={showPassword} />
              <span className="sr-only">
                {showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
              </span>
            </button>
          </div>
          <div className="auth-password-field">
            <FormField
              autoComplete="new-password"
              id="preview-password-confirmation"
              label="Confirmar contraseña"
              placeholder="Repita su contraseña"
              type={showConfirmation ? "text" : "password"}
              value={passwordConfirmation}
              onChange={(event) => setPasswordConfirmation(event.target.value)}
            />
            <button
              className="auth-inline-button"
              onClick={() => setShowConfirmation((current) => !current)}
              type="button"
            >
              <EyeIcon hidden={showConfirmation} />
              <span className="sr-only">
                {showConfirmation
                  ? "Ocultar confirmación"
                  : "Mostrar confirmación"}
              </span>
            </button>
          </div>
        </div>
        <div className="auth-password-hint">Entre 15 y 64 caracteres.</div>
        <fieldset className="auth-consent-group">
          <legend className="sr-only">Decisiones legales</legend>
          <label>
            <input
              checked={acceptedTerms}
              onChange={(event) => setAcceptedTerms(event.target.checked)}
              type="checkbox"
            />
            <span>
              Acepto los{" "}
              <button
                className="auth-text-button"
                onClick={onDocuments}
                type="button"
              >
                Términos y condiciones
              </button>
              .
            </span>
          </label>
          <label>
            <input
              checked={acceptedPrivacy}
              onChange={(event) => setAcceptedPrivacy(event.target.checked)}
              type="checkbox"
            />
            <span>
              He leído el{" "}
              <button
                className="auth-text-button"
                onClick={onDocuments}
                type="button"
              >
                Aviso de privacidad
              </button>
              .
            </span>
          </label>
        </fieldset>
        {error && (
          <Alert tone="error" title="Revise el formulario">
            {error}
          </Alert>
        )}
        <Button type="submit">Crear mi cuenta</Button>
      </form>
      <p className="auth-account-note">
        ¿Ya tiene una cuenta? <span>Inicie sesión</span>
      </p>
      <p className="auth-security-note">
        <span className="auth-shield-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none">
            <path
              d="M12 3.5 19 6v5.1c0 4.5-2.7 7.7-7 9.4-4.3-1.7-7-4.9-7-9.4V6l7-2.5Z"
              stroke="currentColor"
              strokeLinejoin="round"
              strokeWidth="1.8"
            />
            <path
              d="m8.8 12.2 2.1 2.1 4.4-4.4"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.8"
            />
          </svg>
        </span>{" "}
        Seguridad y privacidad desde el diseño
      </p>
    </Card>
  );
}

function RegistrationSuccess({ onResend }: { onResend: () => void }) {
  return (
    <Card className="auth-card auth-card--centered auth-card--register-success">
      <div className="auth-card__brand">
        <Logo />
      </div>
      <StatusIcon kind="mail-success" />
      <h1>Revise su correo electrónico</h1>
      <p className="auth-lead">
        Si la solicitud puede procesarse, recibirá instrucciones para continuar.
      </p>
      <div className="auth-register-note" role="status">
        <span aria-hidden="true" className="auth-info-icon">
          i
        </span>
        Recuerde revisar también la carpeta de correo no deseado.
      </div>
      <Button className="auth-register-primary" onClick={onResend}>
        Reenviar correo de verificación
      </Button>
      <a className="auth-link auth-home-link" href="/">
        <BackArrowIcon />
        Volver al inicio
      </a>
    </Card>
  );
}

function VerificationView({
  view,
  onActivate,
  onResend,
}: {
  view: PreviewView;
  onActivate: () => void;
  onResend: () => void;
}) {
  if (view === "activated") {
    return (
      <Card className="auth-card auth-card--centered auth-card--consolidated">
        <div className="auth-card__brand">
          <Logo />
        </div>
        <StatusIcon kind="success" />
        <h1>Su cuenta está activa</h1>
        <p className="auth-lead">
          Su correo electrónico ha sido verificado correctamente. Ya puede
          continuar.
        </p>
        <Button type="button">Iniciar sesión</Button>
      </Card>
    );
  }
  if (view === "invalid") {
    return (
      <Card className="auth-card auth-card--centered auth-card--consolidated">
        <div className="auth-card__brand">
          <Logo />
        </div>
        <StatusIcon kind="error" />
        <h1>El enlace no está disponible</h1>
        <p className="auth-lead">
          Es posible que el enlace haya vencido o ya se haya utilizado. Solicite
          uno nuevo para continuar.
        </p>
        <Button onClick={onResend}>Solicitar un nuevo enlace</Button>
        <a className="auth-link auth-home-link" href="/">
          <BackArrowIcon />
          Volver al inicio
        </a>
      </Card>
    );
  }
  return (
    <Card className="auth-card auth-card--centered auth-card--consolidated">
      <div className="auth-card__brand">
        <Logo />
      </div>
      <StatusIcon kind="mail" />
      <h1>Confirme su correo electrónico</h1>
      <p className="auth-lead">
        Confirme su dirección de correo electrónico para continuar con la
        activación de su cuenta.
      </p>
      <div className="auth-actions auth-actions--stacked">
        <Button onClick={onActivate}>Verificar correo</Button>
        <Button onClick={onResend} variant="secondary">
          Solicitar un nuevo enlace
        </Button>
      </div>
    </Card>
  );
}

function ResendView({
  success,
  onSuccess,
}: {
  success: boolean;
  onSuccess: () => void;
}) {
  if (success) {
    return (
      <Card className="auth-card auth-card--centered auth-card--consolidated">
        <div className="auth-card__brand">
          <Logo />
        </div>
        <StatusIcon kind="success" />
        <h1>Solicitud de reenvío recibida</h1>
        <p className="auth-lead">
          Si corresponde, recibirá un nuevo enlace de verificación. Revise su
          bandeja de entrada y la carpeta de correo no deseado.
        </p>
        <Button type="button" onClick={() => window.history.back()}>
          Volver al inicio
        </Button>
      </Card>
    );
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
      <form
        className="auth-form"
        onSubmit={(event) => {
          event.preventDefault();
          onSuccess();
        }}
      >
        <FormField
          autoComplete="email"
          id="preview-resend-email"
          label="Correo electrónico"
          placeholder="nombre@ejemplo.com"
          type="email"
        />
        <Button type="submit">Solicitar reenvío</Button>
      </form>
      <a className="auth-link auth-home-link" href="/">
        <BackArrowIcon />
        Volver al inicio
      </a>
    </Card>
  );
}

function AuthPreviewPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const view = toView(searchParams.get("view"));
  const setView = (next: PreviewView) => setSearchParams({ view: next });

  return (
    <main className="auth-preview">
      <PreviewNav onChange={setView} view={view} />
      <section className="auth-preview__content" aria-live="polite">
        {view === "register" && (
          <RegistrationForm
            onDocuments={() => setView("documents")}
            onSuccess={() => setView("register-success")}
          />
        )}
        {view === "documents" && (
          <LegalDocuments onBack={() => setView("register")} />
        )}
        {view === "register-success" && (
          <RegistrationSuccess onResend={() => setView("resend")} />
        )}
        {(view === "verify" || view === "activated" || view === "invalid") && (
          <VerificationView
            onActivate={() => setView("activated")}
            onResend={() => setView("resend")}
            view={view}
          />
        )}
        {(view === "resend" || view === "resend-success") && (
          <ResendView
            onSuccess={() => setView("resend-success")}
            success={view === "resend-success"}
          />
        )}
        {view === "account" && (
          <AccountCard
            name="Persona Sintética"
            identity={{
              id: "preview",
              fullName: "Persona Sintética",
              email: "persona@example.test",
              role: "insured",
              status: "active",
              organization: null,
            }}
            loading={false}
            error=""
            loggingOut={false}
            onRetry={() => undefined}
            onLogout={() => undefined}
          />
        )}
        {view === "unavailable" && (
          <Card className="auth-card auth-card--centered auth-card--consolidated">
            <div className="auth-card__brand">
              <Logo />
            </div>
            <StatusIcon kind="error" />
            <h1>No pudimos cargar los documentos</h1>
            <p className="auth-lead">
              Por el momento, no podemos continuar con su registro. Intente
              nuevamente más tarde.
            </p>
            <Button onClick={() => setView("register")}>
              Volver a intentar
            </Button>
            <a className="auth-link auth-home-link" href="/">
              <BackArrowIcon />
              Volver al inicio
            </a>
          </Card>
        )}
      </section>
    </main>
  );
}

export default AuthPreviewPage;
