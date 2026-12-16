// Centro de Privacidad inicial del asegurado (tarea 1.7). Todas las operaciones existen en el
// backend: consulta, rectificación del nombre, exportación, consentimiento específico y registro
// de solicitudes. Las solicitudes se atienden manualmente; la baja de la cuenta no se registra
// aquí: la ejecuta el titular en /cuenta/eliminar.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  Alert,
  Badge,
  Button,
  Card,
  FormField,
  Spinner,
  ScreenHeader,
} from "../../components/design-system";
import Icon from "../../components/private/Icon";
import AiPrivacySection from "../../components/intelligence/AiPrivacySection";
import { useAuth } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import { describeApiError } from "../../services/apiErrors";
import * as privacy from "../../services/privacyService";
import type {
  PersonalData,
  PrivacyRequestStatus,
  PrivacyRequestType,
} from "../../services/privacyService";
import { formatDateTime } from "../../utils/format";

const REQUEST_LABELS: Record<string, string> = {
  access: "Acceso a mis datos",
  rectification: "Rectificación",
  export: "Exportación",
  deletion: "Eliminación de la cuenta",
  consent_revocation: "Revocación de consentimiento",
};
const STATUS: Record<
  PrivacyRequestStatus,
  { label: string; tone: "info" | "success" | "warning" | "error" }
> = {
  received: { label: "Recibida", tone: "info" },
  in_review: { label: "En revisión", tone: "warning" },
  completed: { label: "Atendida", tone: "success" },
  rejected: { label: "Rechazada", tone: "error" },
  cancelled: { label: "Cancelada", tone: "info" },
};
const PURPOSE_LABELS: Record<string, string> = {
  terms_and_conditions: "Términos y condiciones",
  privacy_notice: "Aviso de privacidad",
  specific_consent: "Consentimiento específico",
  ai_processing: "Procesamiento con inteligencia artificial",
};
const DECISION_LABELS: Record<string, string> = {
  granted: "Otorgado",
  presented: "Presentado",
  revoked: "Revocado",
  declined: "No otorgado",
  acknowledged: "Leído",
};
const REQUESTABLE: PrivacyRequestType[] = [
  "access",
  "rectification",
  "export",
  "deletion",
];

type Feedback = { tone: "success" | "error"; text: string } | null;

export default function PrivacyCenterPage() {
  const { authorized, updateUserName } = useAuth();
  const [data, setData] = useState<PersonalData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [busy, setBusy] = useState(false);
  const [fullName, setFullName] = useState("");
  const [requestType, setRequestType] = useState<PrivacyRequestType>("access");
  const mounted = useRef(true);

  async function load() {
    setLoadError(null);
    try {
      const result = await authorized((token) => privacy.getMyData(token));
      if (!mounted.current) return;
      setData(result);
      setFullName(result.account.fullName);
    } catch (error) {
      if (!mounted.current || error instanceof StaleSessionError) return;
      setLoadError(
        describeApiError(
          error,
          "No pudimos cargar sus datos. Intente nuevamente.",
        ),
      );
    }
  }

  useEffect(() => {
    mounted.current = true;
    void Promise.resolve().then(() => load());
    return () => {
      mounted.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- una consulta al montar.
  }, []);

  /** Las escrituras no se repiten automáticamente ante 401 (no idempotentes). */
  async function run(
    action: (token: string) => Promise<unknown>,
    success: string,
    fallback: string,
  ) {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      await authorized(action, { safeToRepeat: false });
      if (!mounted.current) return;
      setFeedback({ tone: "success", text: success });
      await load();
    } catch (error) {
      if (!mounted.current || error instanceof StaleSessionError) return;
      setFeedback({ tone: "error", text: describeApiError(error, fallback) });
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  async function download() {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const result = await authorized((token) => privacy.exportMyData(token));
      const blob = new Blob([JSON.stringify(result, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "seguria-mis-datos.json";
      link.click();
      URL.revokeObjectURL(url);
      if (mounted.current)
        setFeedback({ tone: "success", text: "Exportación generada." });
    } catch (error) {
      if (!mounted.current || error instanceof StaleSessionError) return;
      setFeedback({
        tone: "error",
        text: describeApiError(error, "No pudimos generar la exportación."),
      });
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  if (loadError)
    return (
      <div className="private-portal__error">
        <Alert tone="error">{loadError}</Alert>
        <Button type="button" variant="secondary" onClick={() => void load()}>
          Reintentar
        </Button>
      </div>
    );
  if (!data)
    return (
      <div aria-live="polite">
        <Spinner label="Cargando su Centro de Privacidad" />
      </div>
    );

  const specific = data.consents.current.find(
    (item) => item.purpose === "specific_consent",
  );
  const specificGranted = specific?.decision === "granted";

  return (
    <div className="private-portal privacy-center">
      <ScreenHeader
        title="Privacidad"
        description="Consulte, corrija y exporte sus datos personales y gestione su consentimiento."
        icon={<Icon name="privacy" />}
      />
      <Card>
        <p>
          Consulte, corrija y exporte sus datos personales, gestione su
          consentimiento y registre solicitudes sobre sus derechos. Solo usted
          puede ver esta información.
        </p>
        <Alert tone="info">
          Versión preliminar sujeta a validación jurídica. Las solicitudes se
          registran y se atienden manualmente. La eliminación de la cuenta es
          distinta: la ejecuta usted mismo y es irreversible.
        </Alert>
        {feedback && <Alert tone={feedback.tone}>{feedback.text}</Alert>}
      </Card>

      <Card>
        <h2>Mis datos personales</h2>
        <dl className="privacy-center__data">
          <dt>Correo electrónico</dt>
          <dd>{data.account.email}</dd>
          <dt>Cuenta creada</dt>
          <dd>{formatDateTime(data.account.createdAt)}</dd>
        </dl>
        <form
          className="privacy-center__form"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            void run(
              async (token) => {
                const result = await privacy.rectifyName(
                  token,
                  fullName.trim(),
                );
                updateUserName(result.account.fullName);
                return result;
              },
              "Su nombre fue actualizado.",
              "No pudimos actualizar su nombre.",
            );
          }}
        >
          <FormField
            id="privacy-full-name"
            label="Nombre completo"
            value={fullName}
            minLength={2}
            maxLength={150}
            required
            onChange={(event) => setFullName(event.target.value)}
          />
          <Button type="submit" disabled={busy}>
            Guardar corrección
          </Button>
        </form>
        <Button
          type="button"
          variant="secondary"
          onClick={() => void download()}
          disabled={busy}
        >
          Exportar mis datos (JSON)
        </Button>
      </Card>

      <Card>
        <h2>Consentimientos</h2>
        <ul className="privacy-center__list">
          {data.consents.current.map((item) => (
            <li key={item.id}>
              <strong>{PURPOSE_LABELS[item.purpose] ?? item.purpose}</strong>{" "}
              <Badge
                tone={
                  ["revoked", "declined"].includes(item.decision)
                    ? "warning"
                    : "success"
                }
              >
                {DECISION_LABELS[item.decision] ?? item.decision}
              </Badge>{" "}
              <span>
                {formatDateTime(item.recordedAt)}
                {item.documentVersion
                  ? ` · versión ${item.documentVersion}`
                  : ""}
              </span>
            </li>
          ))}
        </ul>
        <p>
          El consentimiento específico es opcional y puede revocarlo en
          cualquier momento. Los términos y el aviso de privacidad son
          necesarios para mantener la cuenta.
        </p>
        <Button
          type="button"
          variant={specificGranted ? "danger" : "primary"}
          disabled={busy}
          onClick={() =>
            void run(
              (token) =>
                privacy.setSpecificConsent(
                  token,
                  specificGranted ? "revoked" : "granted",
                ),
              specificGranted
                ? "Consentimiento revocado."
                : "Consentimiento otorgado.",
              "No pudimos actualizar su consentimiento.",
            )
          }
        >
          {specificGranted
            ? "Revocar consentimiento específico"
            : "Otorgar consentimiento específico"}
        </Button>
      </Card>

      <Card>
        <h2>Solicitudes de derechos</h2>
        <form
          className="privacy-center__form"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            if (requestType === "deletion") return;
            void run(
              (token) => privacy.createPrivacyRequest(token, requestType),
              "Solicitud registrada.",
              "No pudimos registrar la solicitud.",
            );
          }}
        >
          <div className="ds-field">
            <label htmlFor="privacy-request-type">Tipo de solicitud</label>
            <select
              id="privacy-request-type"
              className="ds-input"
              value={requestType}
              onChange={(event) =>
                setRequestType(event.target.value as PrivacyRequestType)
              }
            >
              {REQUESTABLE.map((type) => (
                <option key={type} value={type}>
                  {REQUEST_LABELS[type]}
                </option>
              ))}
            </select>
          </div>
          {requestType === "deletion" ? (
            <>
              <p id="privacy-deletion-help">
                La eliminación no se registra como solicitud: se confirma en una
                página aparte, con su contraseña.
              </p>
              <Link
                className="ds-button ds-button--secondary ds-button--md"
                to="/cuenta/eliminar"
                aria-describedby="privacy-deletion-help"
              >
                Continuar a eliminar mi cuenta
              </Link>
            </>
          ) : (
            <Button type="submit" disabled={busy}>
              Registrar solicitud
            </Button>
          )}
        </form>
        {data.privacyRequests.length === 0 ? (
          <p>No ha registrado solicitudes.</p>
        ) : (
          <ul className="privacy-center__list">
            {data.privacyRequests.map((item) => (
              <li key={item.id}>
                <strong>{REQUEST_LABELS[item.requestType]}</strong>{" "}
                <Badge tone={STATUS[item.status].tone}>
                  {STATUS[item.status].label}
                </Badge>{" "}
                <span>{formatDateTime(item.createdAt)}</span>{" "}
                {item.status === "received" && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        (token) => privacy.cancelPrivacyRequest(token, item.id),
                        "Solicitud cancelada.",
                        "No pudimos cancelar la solicitud.",
                      )
                    }
                  >
                    Cancelar
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <AiPrivacySection />
    </div>
  );
}
