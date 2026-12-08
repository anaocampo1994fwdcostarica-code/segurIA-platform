// Conversación de SeguroChat: historial, respuestas citadas y envío sin repetición automática.
import { useCallback, useState, type FormEvent } from "react";
import { Alert, Button } from "../design-system";
import { useAction } from "../../hooks/useAction";
import { useResource } from "../../hooks/useResource";
import * as ai from "../../services/intelligenceService";
import AnswerResult from "./AnswerResult";
import LoadState from "./LoadState";
import TextArea from "./TextArea";
import { AGENT_NAMES, formatDate } from "./labels";

function Message({
  message,
  target,
}: {
  message: ai.ChatMessage;
  target: ai.Target;
}) {
  return (
    <li className={`ai-message ai-message--${message.role}`}>
      <p className="ds-note">
        <strong>{message.role === "user" ? "Usted" : "SeguroChat"}</strong>
        {message.role === "assistant"
          ? ` · ${AGENT_NAMES[message.route] ?? message.route}`
          : ""}{" "}
        · {formatDate(message.createdAt)}
      </p>
      {message.role === "user" ? (
        <p className="ai-message__text">{message.text}</p>
      ) : (
        <AnswerResult answer={message} target={target} />
      )}
    </li>
  );
}

export default function ChatPanel({
  conversationId,
  canRun,
}: {
  conversationId: string;
  canRun: boolean;
}) {
  const load = useCallback(
    (token: string) => ai.getConversation(token, conversationId),
    [conversationId],
  );
  const conversation = useResource(load, "No pudimos abrir la conversación.");
  const action = useAction();
  const [text, setText] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const data = conversation.data?.conversation;

  if (!data)
    return (
      <LoadState
        error={conversation.error}
        label="Abriendo la conversación"
        onRetry={() => void conversation.reload()}
      />
    );
  const target = { policyId: data.policyId, versionId: data.versionId };

  async function submit(event: FormEvent) {
    event.preventDefault();
    const message = text.trim();
    if (!data || action.busy) return;
    if (message.length < 3) {
      action.setError("Escriba un mensaje de al menos 3 caracteres.");
      return;
    }
    setPending(message);
    await action.run(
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
        setText("");
      },
    );
    setPending(null);
  }

  return (
    <div className="ai-stack">
      <div role="log" aria-live="polite" aria-label="Mensajes">
        {data.messages.length === 0 && !pending && (
          <p>
            Aún no hay mensajes. Pregunte, por ejemplo, qué cubre o qué excluye
            su póliza.
          </p>
        )}
        <ul className="ai-chat">
          {data.messages.map((message) => (
            <Message key={message.id} message={message} target={target} />
          ))}
          {pending && (
            <li className="ai-message ai-message--user">
              <p className="ai-message__text">{pending}</p>
              <p className="ds-note">Consultando…</p>
            </li>
          )}
        </ul>
      </div>
      {action.error && (
        <>
          <Alert tone="error">{action.error}</Alert>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void conversation.reload()}
          >
            Actualizar conversación
          </Button>
        </>
      )}
      <form className="ai-stack" onSubmit={(event) => void submit(event)}>
        <TextArea
          id="ai-message"
          label="Su mensaje"
          hint={`${text.length} de 800 caracteres. No incluya datos personales.`}
          maxLength={800}
          value={text}
          disabled={!canRun}
          onChange={(event) => setText(event.target.value)}
        />
        <Button type="submit" loading={action.busy} disabled={!canRun}>
          Enviar
        </Button>
      </form>
    </div>
  );
}
