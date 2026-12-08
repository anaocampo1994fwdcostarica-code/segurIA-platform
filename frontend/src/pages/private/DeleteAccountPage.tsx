// Baja de la cuenta (los tres roles). Irreversible: exige contraseña actual y la frase exacta.
// Si el servidor la acepta, el coordinador limpia la sesión y el guardián de rutas lleva a la
// pantalla pública /cuenta-eliminada.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Alert, Button, Card, FormField } from "../../components/design-system";
import { PasswordField } from "../../components/auth/AuthParts";
import { useAuth } from "../../auth/useAuth";
import { roleHome } from "../../auth/roleHome";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import { describeDeletionError } from "../../services/accountDeletionErrors";
import { ApiError } from "../../services/api";
import { DELETION_PHRASE } from "../../types/auth";

export default function DeleteAccountPage() {
  const { user, deleteAccount } = useAuth();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const mounted = useRef(true);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const ready = password.length > 0 && confirmation === DELETION_PHRASE;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setError("");
    let wrongPassword = false;
    try {
      await deleteAccount(password);
    } catch (requestError) {
      if (!mounted.current || requestError instanceof StaleSessionError) return;
      setError(describeDeletionError(requestError));
      wrongPassword =
        requestError instanceof ApiError &&
        requestError.code === "REAUTHENTICATION_FAILED";
      if (wrongPassword) setPassword("");
    } finally {
      submittingRef.current = false;
      if (mounted.current) setSubmitting(false);
    }
    // Se enfoca cuando el campo vuelve a estar habilitado.
    if (wrongPassword)
      requestAnimationFrame(() =>
        form.current
          ?.querySelector<HTMLInputElement>("#delete-password")
          ?.focus(),
      );
  }

  return (
    <div className="private-portal account-delete">
      <Card aria-labelledby="delete-account-title">
        <h1 id="delete-account-title">Eliminar mi cuenta</h1>
        <Alert tone="warning" title="Esta acción es irreversible">
          No podrá recuperar la cuenta ni la información eliminada.
        </Alert>
        <h2>Qué se elimina</h2>
        <ul>
          <li>Pólizas y documentos.</li>
          <li>Trámites y finanzas.</li>
          <li>Conversaciones y resultados de inteligencia artificial.</li>
        </ul>
        <h2>Qué se conserva</h2>
        <ul>
          <li>
            Sus consentimientos, el registro de esta solicitud y la auditoría
            técnica, sin datos que le identifiquen.
          </li>
          <li>
            El contenido institucional, porque pertenece a la organización.
          </li>
        </ul>
      </Card>

      <Card aria-labelledby="delete-confirm-title">
        <h2 id="delete-confirm-title">Confirme la eliminación</h2>
        <form
          ref={form}
          className="auth-form account-delete__form"
          onSubmit={(event) => void submit(event)}
          noValidate
        >
          <PasswordField
            id="delete-password"
            label="Contraseña actual"
            autoComplete="current-password"
            value={password}
            disabled={submitting}
            onChange={setPassword}
          />
          <FormField
            id="delete-confirmation"
            label={`Escriba ${DELETION_PHRASE}`}
            hint="Exactamente como aparece, en mayúsculas."
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            required
            value={confirmation}
            disabled={submitting}
            onChange={(event) => setConfirmation(event.target.value)}
          />
          {error && <Alert tone="error">{error}</Alert>}
          <Button
            type="submit"
            variant="danger"
            disabled={!ready}
            loading={submitting}
            aria-busy={submitting}
          >
            {submitting ? "Eliminando…" : "Eliminar mi cuenta definitivamente"}
          </Button>
          <Link className="auth-link" to={roleHome(user?.role)}>
            Cancelar y volver a mi inicio
          </Link>
        </form>
      </Card>
    </div>
  );
}
