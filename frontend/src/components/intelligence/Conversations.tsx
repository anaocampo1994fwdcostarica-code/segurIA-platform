// Asistente: lista de conversaciones (crear, abrir, eliminar con confirmación) y panel del chat.
// En pantallas angostas la lista es un cajón que se abre desde la cabecera del chat.
import { useState, type KeyboardEvent } from "react";
import { Alert, Button } from "../design-system";
import { useAction } from "../../hooks/useAction";
import type { PolicySelection } from "../../hooks/usePolicySelection";
import { useResource } from "../../hooks/useResource";
import * as ai from "../../services/intelligenceService";
import AssistantPolicyBar from "./AssistantPolicyBar";
import ChatPanel from "./ChatPanel";
import LoadState from "./LoadState";
import { POLICY_TYPES } from "./labels";
import { formatDateTime } from "../../utils/format";

export default function Conversations({
  selection,
  canRun,
  benefitContext,
}: {
  selection: PolicySelection;
  canRun: boolean;
  benefitContext?: string;
}) {
  const list = useResource(
    ai.listConversations,
    "No pudimos cargar sus conversaciones.",
  );
  const action = useAction();
  const [selected, setSelected] = useState<string | null>(null);
  const [initial, setInitial] = useState<{ id: string; text: string } | null>(
    null,
  );
  const [removing, setRemoving] = useState<string | null>(null);
  const [drawer, setDrawer] = useState(false);
  const conversations = list.data?.conversations;
  const { policyId, versionId } = selection;

  const policyName = (item: ai.Conversation) => {
    const policy = selection.policies?.find((p) => p.id === item.policyId);
    return policy
      ? `${POLICY_TYPES[policy.policyType]} ${policy.policyNumberMasked}`
      : "Póliza";
  };
  const label = (item: ai.Conversation) =>
    `${policyName(item)} · ${formatDateTime(item.updatedAt)}`;

  const open = (id: string | null) => {
    setSelected(id);
    setRemoving(null);
    setDrawer(false);
  };

  // La conversación se crea con el primer mensaje: no quedan conversaciones vacías.
  const start = (text: string) =>
    action.run(
      (token) => ai.createConversation(token, { policyId, versionId }),
      "No pudimos crear la conversación.",
      ({ conversation }) => {
        list.setData({
          conversations: [conversation, ...(conversations ?? [])],
        });
        setInitial({ id: conversation.id, text });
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

  const escape = (event: KeyboardEvent) => {
    if (event.key === "Escape" && drawer) setDrawer(false);
  };
  const current = conversations?.find((item) => item.id === selected);

  return (
    <div
      className={`assistant-shell${drawer ? " assistant-shell--open" : ""}`}
      onKeyDown={escape}
    >
      <aside
        id="assistant-side"
        className="assistant-side"
        aria-labelledby="conversations-title"
      >
        <h2 id="conversations-title">Mis conversaciones</h2>
        <Button
          type="button"
          className="assistant-new"
          disabled={!conversations}
          onClick={() => open(null)}
        >
          Nueva consulta
        </Button>
        {!conversations ? (
          <LoadState
            error={list.error}
            label="Cargando conversaciones"
            onRetry={() => void list.reload()}
          />
        ) : conversations.length === 0 ? (
          <p className="assistant-muted">Todavía no tiene conversaciones.</p>
        ) : (
          <ul className="assistant-list">
            {conversations.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="assistant-choice"
                  aria-current={selected === item.id ? "true" : undefined}
                  onClick={() => open(item.id)}
                >
                  <span>{policyName(item)}</span>
                  <small>{formatDateTime(item.updatedAt)}</small>
                </button>
                {removing === item.id ? (
                  <div className="assistant-confirm">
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
        {action.error && selected && <Alert tone="error">{action.error}</Alert>}
      </aside>
      <section className="assistant-main" aria-labelledby="chat-title">
        <header className="assistant-main__head">
          <button
            type="button"
            className="assistant-drawer-toggle"
            aria-expanded={drawer}
            aria-controls="assistant-side"
            onClick={() => setDrawer((value) => !value)}
          >
            Mis conversaciones
          </button>
          <h2 id="chat-title">
            {current ? policyName(current) : "Nueva consulta"}
          </h2>
          <AssistantPolicyBar
            selection={selection}
            hint={
              current
                ? "La póliza y versión elegidas se usan en la próxima consulta nueva."
                : undefined
            }
          />
        </header>
        <ChatPanel
          key={selected ?? "nueva"}
          conversationId={selected}
          canRun={canRun}
          canStart={Boolean(versionId)}
          onStart={start}
          startError={selected ? null : action.error}
          initialMessage={initial?.id === selected ? initial?.text : undefined}
          initialPrompt={benefitContext ? `Quiero consultar sobre el beneficio seleccionado en Mis beneficios. Referencia: ${benefitContext}.` : undefined}
        />
      </section>
    </div>
  );
}
