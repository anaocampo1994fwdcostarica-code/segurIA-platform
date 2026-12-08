// Lista de conversaciones (crear, abrir, eliminar con confirmación) y panel del chat.
import { useState } from "react";
import { Alert, Button, Card } from "../design-system";
import { useAction } from "../../hooks/useAction";
import type { PolicySelection } from "../../hooks/usePolicySelection";
import { useResource } from "../../hooks/useResource";
import * as ai from "../../services/intelligenceService";
import ChatPanel from "./ChatPanel";
import LoadState from "./LoadState";
import { formatDate, POLICY_TYPES } from "./labels";

export default function Conversations({
  selection,
  canRun,
}: {
  selection: PolicySelection;
  canRun: boolean;
}) {
  const list = useResource(
    ai.listConversations,
    "No pudimos cargar sus conversaciones.",
  );
  const action = useAction();
  const [selected, setSelected] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const conversations = list.data?.conversations;
  const { policyId, versionId } = selection;

  const label = (item: ai.Conversation) => {
    const policy = selection.policies?.find((p) => p.id === item.policyId);
    const name = policy
      ? `${POLICY_TYPES[policy.policyType]} ${policy.policyNumberMasked}`
      : "Póliza";
    return `${name} · ${formatDate(item.updatedAt)}`;
  };

  const create = () =>
    action.run(
      (token) => ai.createConversation(token, { policyId, versionId }),
      "No pudimos crear la conversación.",
      ({ conversation }) => {
        list.setData({
          conversations: [conversation, ...(conversations ?? [])],
        });
        setSelected(conversation.id);
      },
    );

  const remove = (id: string) =>
    action.run(
      (token) => ai.deleteConversation(token, id),
      "No pudimos eliminar la conversación.",
      () => {
        list.setData({
          conversations: (conversations ?? []).filter((c) => c.id !== id),
        });
        if (selected === id) setSelected(null);
        setRemoving(null);
      },
    );

  return (
    <div className="ai-columns">
      <Card aria-labelledby="conversations-title">
        <h2 id="conversations-title">Conversaciones</h2>
        <Button
          type="button"
          disabled={!versionId || !conversations || action.busy}
          onClick={() => void create()}
        >
          Nueva conversación
        </Button>
        {action.error && <Alert tone="error">{action.error}</Alert>}
        {!conversations ? (
          <LoadState
            error={list.error}
            label="Cargando conversaciones"
            onRetry={() => void list.reload()}
          />
        ) : conversations.length === 0 ? (
          <p>Todavía no tiene conversaciones.</p>
        ) : (
          <ul className="ai-list">
            {conversations.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="ai-choice"
                  aria-current={selected === item.id ? "true" : undefined}
                  onClick={() => setSelected(item.id)}
                >
                  {label(item)}
                </button>
                {removing === item.id ? (
                  <div className="insurance-actions">
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      disabled={action.busy}
                      onClick={() => void remove(item.id)}
                    >
                      Confirmar eliminación
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setRemoving(null)}
                    >
                      Cancelar
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Eliminar conversación ${label(item)}`}
                    onClick={() => setRemoving(item.id)}
                  >
                    Eliminar
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card aria-labelledby="chat-title">
        <h2 id="chat-title">Conversación</h2>
        {selected ? (
          <ChatPanel key={selected} conversationId={selected} canRun={canRun} />
        ) : (
          <p>Elija una conversación o cree una nueva.</p>
        )}
      </Card>
    </div>
  );
}
