import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Alert, Button } from "../design-system";
import { useAction } from "../../hooks/useAction";
import { useResource } from "../../hooks/useResource";
import * as ai from "../../services/intelligenceService";
import { ConsentRecheckContext } from "./consentContext";
import AssistantAvatar from "./AssistantAvatar";

export default function ChatConsentGate({
  children,
}: {
  children: (state: {
    granted: boolean;
    canRequest: boolean;
    requestConsent: () => void;
    cancelCount: number;
  }) => ReactNode;
}) {
  const consent = useResource(
    ai.getAiConsent,
    "No pudimos consultar su autorización para usar IA.",
  );
  const action = useAction();
  const [open, setOpen] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [cancelCount, setCancelCount] = useState(0);
  const [returnFocus, setReturnFocus] = useState<HTMLElement | null>(null);
  const granted = Boolean(consent.data?.available && consent.data.granted);
  const canRequest = Boolean(consent.data?.available && !granted);

  const close = () => {
    setOpen(false);
    setAccepted(false);
    action.setError(null);
    returnFocus?.focus();
  };
  const cancel = () => {
    close();
    setCancelCount((value) => value + 1);
  };
  const authorize = (event: FormEvent) => {
    event.preventDefault();
    if (!accepted) return;
    void action.run(
      (token) => ai.setAiConsent(token, "granted"),
      "No pudimos guardar su autorización.",
      (result) => {
        consent.setData(result);
        close();
      },
    );
  };

  return (
    <ConsentRecheckContext.Provider
      value={() => {
        void consent.reload();
      }}
    >
      {children({
        granted,
        canRequest,
        cancelCount,
        requestConsent: () => {
          if (canRequest) {
            setReturnFocus(
              document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null,
            );
            setOpen(true);
          }
        },
      })}
      {consent.error && <Alert tone="error">{consent.error}</Alert>}
      {open && canRequest && (
        <div
          className="chat-consent-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) cancel();
          }}
        >
          <section
            className="chat-consent-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="chat-consent-title"
            aria-describedby="chat-consent-description"
            onKeyDown={(event) => {
              if (event.key === "Escape") cancel();
              if (event.key !== "Tab") return;
              const controls = Array.from(
                event.currentTarget.querySelectorAll<HTMLElement>(
                  "a[href], input:not(:disabled), button:not(:disabled)",
                ),
              );
              const first = controls[0];
              const last = controls.at(-1);
              if (event.shiftKey && document.activeElement === first && last) {
                event.preventDefault();
                last.focus();
              } else if (
                !event.shiftKey &&
                document.activeElement === last &&
                first
              ) {
                event.preventDefault();
                first.focus();
              }
            }}
          >
            <h2 id="chat-consent-title">
              <AssistantAvatar /> Autorización para utilizar inteligencia
              artificial
            </h2>
            <p id="chat-consent-description">
              SegurIA utiliza inteligencia artificial para ayudarle a comprender
              sus pólizas, consultar sus beneficios y orientarle sobre sus
              seguros. Consulte las condiciones de procesamiento de su
              información antes de continuar.
            </p>
            <Link
              to="/asegurado/privacidad#inteligencia-artificial"
              onClick={cancel}
            >
              Consultar política de privacidad y condiciones de procesamiento
            </Link>
            {consent.data?.document?.version.startsWith("synthetic") && (
              <p className="chat-consent-test-note">
                Entorno de pruebas: utilice solo datos sintéticos. Esta
                autorización no es válida para clientes reales.
              </p>
            )}
            <form onSubmit={authorize}>
              <label>
                <input
                  type="checkbox"
                  autoFocus
                  checked={accepted}
                  onChange={(event) => setAccepted(event.target.checked)}
                />
                He leído las condiciones y autorizo el procesamiento de mi
                información mediante inteligencia artificial.
              </label>
              {action.error && <Alert tone="error">{action.error}</Alert>}
              <div className="chat-consent-actions">
                <Button type="button" variant="secondary" onClick={cancel}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={!accepted || action.busy}>
                  Autorizar y continuar
                </Button>
              </div>
            </form>
          </section>
        </div>
      )}
    </ConsentRecheckContext.Provider>
  );
}
