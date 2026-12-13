// Compuerta reutilizable del consentimiento `ai_processing`: muestra el texto vigente, exige
// una acción explícita y permite revocar. El contenido decide qué ocultar con `granted`.
import { useState, type FormEvent, type ReactNode } from "react";
import { Alert, Button, Card } from "../design-system";
import { useAction } from "../../hooks/useAction";
import { useResource } from "../../hooks/useResource";
import * as ai from "../../services/intelligenceService";
import { ConsentRecheckContext } from "./consentContext";
import LoadState from "./LoadState";
import { formatDateTime } from "../../utils/format";

export default function ConsentGate({
  children,
  onDecision,
  compact = false,
}: {
  children: (granted: boolean) => ReactNode;
  compact?: boolean;
  /** Se llama después de autorizar o revocar con éxito. */
  onDecision?: (decision: "granted" | "revoked") => void;
}) {
  const consent = useResource(
    ai.getAiConsent,
    "No pudimos consultar su autorización para usar IA.",
  );
  const action = useAction();
  const [accepted, setAccepted] = useState(false);
  const data = consent.data;
  const granted = Boolean(data?.available && data.granted);

  const decide = (decision: "granted" | "revoked") =>
    action.run(
      (token) => ai.setAiConsent(token, decision),
      "No pudimos actualizar su autorización.",
      (result) => {
        setAccepted(false);
        consent.setData(result);
        onDecision?.(decision);
      },
    );

  const text = data?.document && (
    <div
      className="ai-scroll"
      tabIndex={0}
      role="region"
      aria-label="Texto de la autorización para usar IA"
    >
      {data.document.content}
    </div>
  );

  let panel: ReactNode;
  if (!data)
    panel = (
      <LoadState
        error={consent.error}
        label="Consultando su autorización"
        onRetry={() => void consent.reload()}
      />
    );
  else if (!data.available)
    panel = (
      <Alert tone="warning">
        La autorización para usar IA no está disponible, por lo que no se pueden
        hacer consultas nuevas.
      </Alert>
    );
  else if (!data.granted)
    panel = compact ? (
      <details className="ai-consent">
        <summary>Autorizar procesamiento con IA</summary>
        <Card aria-labelledby="ai-consent-title">
          <h2 id="ai-consent-title">Autorización para usar IA</h2>
          <p>
            Lea el texto (versión {data.document?.version}). Sin su autorización
            no se envía información a la IA.
          </p>
          {text}
          <form
            className="ai-stack"
            onSubmit={(event: FormEvent) => {
              event.preventDefault();
              if (accepted) void decide("granted");
            }}
          >
            <label className="ai-check">
              <input
                type="checkbox"
                checked={accepted}
                onChange={(event) => setAccepted(event.target.checked)}
              />
              He leído el texto y autorizo el procesamiento con IA.
            </label>
            <Button type="submit" disabled={!accepted || action.busy}>
              Autorizar procesamiento con IA
            </Button>
          </form>
        </Card>
      </details>
    ) : (
      <Card aria-labelledby="ai-consent-title">
        <h2 id="ai-consent-title">Autorización para usar IA</h2>
        <p>
          Lea el texto (versión {data.document?.version}). Sin su autorización
          no se envía información a la IA.
        </p>
        {text}
        <form
          className="ai-stack"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            if (accepted) void decide("granted");
          }}
        >
          <label className="ai-check">
            <input
              type="checkbox"
              checked={accepted}
              onChange={(event) => setAccepted(event.target.checked)}
            />
            He leído el texto y autorizo el procesamiento con IA.
          </label>
          <Button type="submit" disabled={!accepted || action.busy}>
            Autorizar procesamiento con IA
          </Button>
        </form>
      </Card>
    );
  else
    panel = (
      <details className="ai-consent">
        <summary>Procesamiento con IA autorizado (ver o revocar)</summary>
        <p className="ds-note">
          Versión {data.document?.version}
          {data.decidedAt ? ` · ${formatDateTime(data.decidedAt)}` : ""}
        </p>
        {text}
        <Button
          type="button"
          variant="danger"
          size="sm"
          disabled={action.busy}
          onClick={() => void decide("revoked")}
        >
          Revocar autorización
        </Button>
      </details>
    );

  return (
    <ConsentRecheckContext.Provider value={() => void consent.reload()}>
      {panel}
      {action.error && <Alert tone="error">{action.error}</Alert>}
      {children(granted)}
    </ConsentRecheckContext.Provider>
  );
}
