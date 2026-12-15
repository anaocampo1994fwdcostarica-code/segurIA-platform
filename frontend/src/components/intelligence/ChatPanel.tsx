// Conversación del Asistente: historial con desplazamiento propio, saludo inicial, envío sin
// repetición automática y campo de escritura anclado al pie.
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Button } from "../design-system";
import { useAction } from "../../hooks/useAction";
import { useAuth } from "../../auth/useAuth";
import { useResource } from "../../hooks/useResource";
import * as ai from "../../services/intelligenceService";
import AssistantAnswer from "./AssistantAnswer";
import AssistantAvatar from "./AssistantAvatar";
import AssistantWelcome from "./AssistantWelcome";
import Composer from "./Composer";
import LoadState from "./LoadState";
import { ASSISTANT_NAME } from "./assistantLabels";
import { formatDateTime } from "../../utils/format";

const time = (value: string) =>
  new Date(value).toLocaleTimeString("es-CR", {
    hour: "2-digit",
    minute: "2-digit",
  });

function Message({
  message,
  target,
}: {
  message: ai.ChatMessage;
  target: ai.Target;
}) {
  if (message.role === "user")
    return (
      <li className="assistant-msg assistant-msg--user">
        <div className="assistant-bubble">
          <span className="assistant-sr">Usted: </span>
          <p className="assistant-user-text">{message.text}</p>
        </div>
        <time
          dateTime={message.createdAt}
          title={formatDateTime(message.createdAt)}
        >
          {time(message.createdAt)}
        </time>
      </li>
    );
  return (
    <li className="assistant-msg assistant-msg--assistant">
      <AssistantAvatar />
      <div className="assistant-msg__body">
        <div className="assistant-bubble">
          <span className="assistant-sr">{ASSISTANT_NAME}: </span>
          <AssistantAnswer answer={message} target={target} />
        </div>
        <time
          dateTime={message.createdAt}
          title={formatDateTime(message.createdAt)}
        >
          {time(message.createdAt)}
        </time>
      </div>
    </li>
  );
}

function Pending({ text }: { text: string }) {
  return (
    <>
      <li className="assistant-msg assistant-msg--user">
        <div className="assistant-bubble">
          <span className="assistant-sr">Usted: </span>
          <p className="assistant-user-text">{text}</p>
        </div>
      </li>
      <li className="assistant-msg assistant-msg--assistant">
        <AssistantAvatar />
        <div
          className="assistant-bubble assistant-bubble--typing"
          role="status"
        >
          <span className="assistant-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span>Procesando su consulta…</span>
        </div>
      </li>
    </>
  );
}

export default function ChatPanel({
  conversationId,
  canRun,
  canRequestConsent = false,
  onNeedConsent,
  consentCancelCount = 0,
  canStart = true,
  onStart,
  startError,
  initialMessage,
  initialPrompt,
  floating = false,
}: {
  /** Sin conversación abierta se muestra el saludo y el primer mensaje la crea. */
  conversationId: string | null;
  canRun: boolean;
  canRequestConsent?: boolean;
  onNeedConsent?: () => void;
  consentCancelCount?: number;
  canStart?: boolean;
  onStart?: (message: string) => Promise<boolean>;
  startError?: string | null;
  /** Mensaje que se envía una sola vez al abrir una conversación recién creada. */
  initialMessage?: string;
  initialPrompt?: string;
  floating?: boolean;
}) {
  const { user } = useAuth();
  const load = useCallback(
    (token: string) =>
      ai.getConversation(token, conversationId ?? "sin-conversacion"),
    [conversationId],
  );
  const conversation = useResource(
    conversationId ? load : null,
    "No pudimos abrir la conversación.",
  );
  const action = useAction();
  const [text, setText] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const awaitingConsent = useRef<string | null>(null);
  const cancelCountSeen = useRef(consentCancelCount);
  const data = conversation.data?.conversation;
  const end = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const messageCount = data?.messages.length ?? 0;

  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "end", behavior: "auto" });
  }, [messageCount, pending]);

  async function send(raw: string) {
    const message = raw.trim();
    if (action.busy || pending) return;
    if (message.length < 3) {
      action.setError("Escriba un mensaje de al menos 3 caracteres.");
      return;
    }
    if (!canRun) {
      if (canRequestConsent && onNeedConsent) {
        awaitingConsent.current = message;
        onNeedConsent();
      }
      return;
    }
    if (!conversationId) {
      if (!onStart || !canStart) return;
      setPending(message);
      const created = await onStart(message);
      if (!created) setPending(null);
      return;
    }
    if (!data) return;
    setPending(message);
    const ok = await action.run(
      (token) => ai.sendMessage(token, conversationId, message),
      "No pudimos enviar su mensaje.",
      ({ reply }) => {
        const createdAt = new Date().toISOString();
        const id = `local-${data.messages.length}`;
        conversation.setData({
          conversation: {
            ...data,
            messages: [
              ...data.messages,
              { id: `${id}-u`, role: "user", createdAt, text: message },
              { ...reply, id: `${id}-a`, role: "assistant", createdAt },
            ],
          },
        });
        setText((current) => (current.trim() === message ? "" : current));
      },
    );
    // Un envío fallido no pierde lo escrito: el texto vuelve al campo para reintentarlo.
    if (!ok) setText((current) => current || message);
    setPending(null);
  }

  useEffect(() => {
    if (cancelCountSeen.current !== consentCancelCount) {
      cancelCountSeen.current = consentCancelCount;
      awaitingConsent.current = null;
      return;
    }
    if (!canRun || !awaitingConsent.current || (conversationId && !data))
      return;
    const message = awaitingConsent.current;
    awaitingConsent.current = null;
    void send(message);
  });

  // Primera consulta de una conversación creada a partir del saludo o de una sugerencia.
  useEffect(() => {
    if (!initialMessage || !data || started.current || !canRun) return;
    started.current = true;
    void send(initialMessage);
  });

  if (conversationId && !data)
    return (
      <LoadState
        error={conversation.error}
        label="Abriendo la conversación"
        onRetry={() => void conversation.reload()}
      />
    );
  const target = data && { policyId: data.policyId, versionId: data.versionId };
  const empty = messageCount === 0 && !pending;
  const error = action.error ?? startError ?? null;
  const busy = action.busy || Boolean(pending);

  return (
    <div className="assistant-chat">
      <div
        className="assistant-scroll"
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-label="Mensajes"
        tabIndex={0}
      >
        {empty &&
          (initialPrompt ? (
            <div className="assistant-welcome">
              <AssistantAvatar />
              <p>Consulta sobre el beneficio seleccionado</p>
              <Button
                type="button"
                disabled={
                  (!canRun && !canRequestConsent) ||
                  busy ||
                  (!conversationId && !canStart)
                }
                onClick={() => void send(initialPrompt)}
              >
                Consultar ahora
              </Button>
            </div>
          ) : (
            <AssistantWelcome
              fullName={user?.fullName}
              floating={floating}
              disabled={
                (!canRun && !canRequestConsent) ||
                busy ||
                (!conversationId && !canStart)
              }
              onPick={(question) =>
                floating ? setText(question) : void send(question)
              }
            />
          ))}
        <ol className="assistant-thread">
          {data?.messages.map((message) => (
            <Message key={message.id} message={message} target={target!} />
          ))}
          {pending && <Pending text={pending} />}
        </ol>
        <div ref={end} />
      </div>
      <div className="assistant-footer">
        {error && (
          <div className="assistant-error">
            <Alert tone="error">{error}</Alert>
            {conversationId && action.error && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void conversation.reload()}
              >
                Actualizar conversación
              </Button>
            )}
          </div>
        )}
        <Composer
          value={text}
          onChange={setText}
          onSubmit={() => void send(text)}
          disabled={
            (!canRun && !canRequestConsent) || (!conversationId && !canStart)
          }
          busy={busy}
          error={error}
          floating={floating}
        />
      </div>
    </div>
  );
}
