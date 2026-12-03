import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  Alert,
  Button,
  Card,
  FormField,
  Logo,
} from "../../components/design-system";
import { ApiError } from "../../services/api";
import {
  getRegistrationDocuments,
  registerInsured,
} from "../../services/authService";
import {
  parseRegistrationDocuments,
  type RegistrationLegalDocument,
} from "../../types/auth";

function EyeIcon({ hidden }: { hidden: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className="auth-eye-icon"
      viewBox="0 0 24 24"
      fill="none"
    >
      {hidden ? (
        <path
          d="M3 3l18 18M9.9 5.2A10.8 10.8 0 0 1 12 5c5.2 0 8.8 4.2 9.7 7-.3.8-1.1 2.3-2.6 3.8M6.2 6.2C4.5 7.4 3.4 9 2.3 12c.6 1.6 2.5 4.4 6.1 6.1"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.8"
        />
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

function errorMessage(error: unknown, fallback: string) {
  if (!(error instanceof ApiError)) return fallback;
  if (error.status === 429)
    return "Demasiadas solicitudes. Intente nuevamente más tarde.";
  if (error.status === 503)
    return "Por el momento, no podemos continuar con su registro. Intente nuevamente más tarde.";
  if (error.status === 400 && error.detalles?.length)
    return error.detalles[0]?.mensaje ?? fallback;
  if (error.kind === "network" || error.kind === "timeout")
    return "No pudimos conectar con el servicio. Intente nuevamente más tarde.";
  return fallback;
}

function documentTitle(document: RegistrationLegalDocument) {
  if (document.documentType === "terms_and_conditions")
    return "Términos y condiciones";
  if (document.documentType === "privacy_notice") return "Aviso de privacidad";
  return "Consentimiento específico";
}

function RegistrationDocumentsDialog({
  document,
  onClose,
}: {
  document: RegistrationLegalDocument;
  onClose: () => void;
}) {
  return (
    <div className="auth-dialog-backdrop">
      <section
        className="auth-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="registration-document-title"
        onKeyDown={(event) => event.key === "Escape" && onClose()}
        tabIndex={-1}
      >
        <div className="auth-dialog__header">
          <h2 id="registration-document-title">{documentTitle(document)}</h2>
          <button
            className="auth-dialog__close"
            type="button"
            aria-label="Cerrar documento"
            autoFocus
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <div className="auth-dialog__body">
          <p>Versión {document.version}</p>
          <p>{document.content}</p>
        </div>
      </section>
    </div>
  );
}

function RegistrationSuccess() {
  const navigate = useNavigate();
  return (
    <Card className="auth-card auth-card--centered auth-card--register-success">
      <div className="auth-card__brand">
        <Logo />
      </div>
      <div
        className="auth-status-icon auth-status-icon--mail-success"
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" fill="none">
          <rect x="3.5" y="5.5" width="17" height="13" rx="2" />
          <path d="m4.5 7 7.5 6 7.5-6m-4 7-2 2-2-2" />
        </svg>
      </div>
      <h1>Revise su correo electrónico</h1>
      <p className="auth-lead">
        Si la solicitud puede procesarse, recibirá instrucciones para continuar.
      </p>
      <div className="auth-register-note" role="status">
        <span className="auth-info-icon" aria-hidden="true">
          i
        </span>
        Recuerde revisar también la carpeta de correo no deseado.
      </div>
      <Button
        className="auth-register-primary"
        onClick={() => navigate("/verificar-correo?resend=1")}
      >
        Reenviar correo de verificación
      </Button>
      <a className="auth-link auth-home-link" href="/">
        <ArrowIcon />
        Volver al inicio
      </a>
    </Card>
  );
}

export default function RegistrationPage() {
  const [documents, setDocuments] = useState<RegistrationLegalDocument[]>([]);
  const [loadingDocuments, setLoadingDocuments] = useState(true);
  const [documentError, setDocumentError] = useState("");
  const [selectedDocument, setSelectedDocument] =
    useState<RegistrationLegalDocument | null>(null);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [acceptedPrivacy, setAcceptedPrivacy] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [accepted, setAccepted] = useState(false);

  async function loadDocuments(signal?: AbortSignal) {
    setLoadingDocuments(true);
    setDocumentError("");
    try {
      const response = await getRegistrationDocuments(signal);
      const parsed = parseRegistrationDocuments(response);
      const hasRequired =
        parsed.some((item) => item.documentType === "terms_and_conditions") &&
        parsed.some((item) => item.documentType === "privacy_notice");
      if (!parsed.length || !hasRequired)
        throw new Error("Documentos legales no disponibles.");
      setDocuments(parsed);
    } catch (loadError) {
      if (loadError instanceof ApiError && loadError.kind === "aborted") return;
      setDocumentError(
        errorMessage(
          loadError,
          "No pudimos cargar los documentos. Intente nuevamente más tarde.",
        ),
      );
    } finally {
      setLoadingDocuments(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve().then(() => loadDocuments(controller.signal));
    return () => controller.abort();
  }, []);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || loadingDocuments || documentError) return;
    setError("");
    if (fullName.trim().length < 2 || fullName.trim().length > 150)
      return setError("Ingrese un nombre válido.");
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      email.trim().length > 320
    )
      return setError("Ingrese un correo electrónico válido.");
    if (password.length < 15 || password.length > 64)
      return setError("Utilice una contraseña de entre 15 y 64 caracteres.");
    if (new TextEncoder().encode(password).length > 72)
      return setError("La contraseña supera el límite de 72 bytes UTF-8.");
    if (password !== confirmation)
      return setError("La confirmación de contraseña no coincide.");
    if (!acceptedTerms || !acceptedPrivacy)
      return setError(
        "Revise las decisiones legales obligatorias antes de continuar.",
      );
    const terms = documents.find(
      (item) => item.documentType === "terms_and_conditions",
    );
    const privacy = documents.find(
      (item) => item.documentType === "privacy_notice",
    );
    if (!terms || !privacy)
      return setError("Los documentos legales no están disponibles.");
    const request = {
      fullName: fullName.trim(),
      email: email.trim().toLowerCase(),
      password,
      legalDecisions: [
        { legalDocumentVersionId: terms.id, decision: "granted" as const },
        {
          legalDocumentVersionId: privacy.id,
          decision: "acknowledged" as const,
        },
      ],
    };
    setPassword("");
    setConfirmation("");
    setSubmitting(true);
    void registerInsured(request)
      .then(() => setAccepted(true))
      .catch((submitError: unknown) =>
        setError(
          errorMessage(
            submitError,
            "No pudimos procesar la solicitud. Intente nuevamente más tarde.",
          ),
        ),
      )
      .finally(() => setSubmitting(false));
  }

  if (accepted)
    return (
      <main className="auth-preview auth-functional">
        <section className="auth-preview__content">
          <RegistrationSuccess />
        </section>
      </main>
    );

  return (
    <main className="auth-preview auth-functional">
      <section className="auth-preview__content" aria-live="polite">
        <Card className="auth-card auth-card--register-functional">
          <div className="auth-card__brand">
            <Logo />
          </div>
          <div className="auth-card__heading">
            <h1>Cree su cuenta</h1>
            <p className="auth-lead">Comience a gestionar sus seguros.</p>
          </div>
          {loadingDocuments ? (
            <p role="status">Cargando documentos legales…</p>
          ) : documentError ? (
            <div className="auth-functional-error">
              <Alert tone="error">{documentError}</Alert>
              <Button type="button" onClick={() => void loadDocuments()}>
                Reintentar
              </Button>
            </div>
          ) : (
            <form className="auth-form" onSubmit={submit} noValidate>
              <FormField
                id="registration-full-name"
                label="Nombre completo"
                placeholder="Ej. Persona Sintética"
                autoComplete="name"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
              />
              <FormField
                id="registration-email"
                label="Correo electrónico"
                placeholder="nombre@ejemplo.com"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
              <div className="auth-password-row">
                <div className="auth-password-field">
                  <FormField
                    id="registration-password"
                    label="Contraseña"
                    placeholder="Mínimo 15 caracteres"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                  <button
                    className="auth-inline-button"
                    type="button"
                    aria-label={
                      showPassword ? "Ocultar contraseña" : "Mostrar contraseña"
                    }
                    onClick={() => setShowPassword((value) => !value)}
                  >
                    <EyeIcon hidden={showPassword} />
                  </button>
                </div>
                <div className="auth-password-field">
                  <FormField
                    id="registration-confirmation"
                    label="Confirmar contraseña"
                    placeholder="Repita su contraseña"
                    type={showConfirmation ? "text" : "password"}
                    autoComplete="new-password"
                    value={confirmation}
                    onChange={(event) => setConfirmation(event.target.value)}
                  />
                  <button
                    className="auth-inline-button"
                    type="button"
                    aria-label={
                      showConfirmation
                        ? "Ocultar confirmación"
                        : "Mostrar confirmación"
                    }
                    onClick={() => setShowConfirmation((value) => !value)}
                  >
                    <EyeIcon hidden={showConfirmation} />
                  </button>
                </div>
              </div>
              <p className="auth-password-hint">Entre 15 y 64 caracteres.</p>
              <fieldset className="auth-consent-group">
                <legend className="sr-only">Decisiones legales</legend>
                <label>
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(event) => setAcceptedTerms(event.target.checked)}
                  />
                  <span>
                    Acepto los{" "}
                    <button
                      className="auth-text-button"
                      type="button"
                      onClick={() =>
                        setSelectedDocument(
                          documents.find(
                            (item) =>
                              item.documentType === "terms_and_conditions",
                          ) ?? null,
                        )
                      }
                    >
                      Términos y condiciones
                    </button>
                    .
                  </span>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={acceptedPrivacy}
                    onChange={(event) =>
                      setAcceptedPrivacy(event.target.checked)
                    }
                  />
                  <span>
                    He leído el{" "}
                    <button
                      className="auth-text-button"
                      type="button"
                      onClick={() =>
                        setSelectedDocument(
                          documents.find(
                            (item) => item.documentType === "privacy_notice",
                          ) ?? null,
                        )
                      }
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
              <Button type="submit" disabled={submitting}>
                {submitting ? "Procesando…" : "Crear mi cuenta"}
              </Button>
            </form>
          )}
        </Card>
      </section>
      {selectedDocument && (
        <RegistrationDocumentsDialog
          document={selectedDocument}
          onClose={() => setSelectedDocument(null)}
        />
      )}
    </main>
  );
}
