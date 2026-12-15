// Asistente: lista de conversaciones (crear, abrir, eliminar con confirmación) y panel del chat.
// En pantallas angostas la lista es un cajón que se abre desde la cabecera del chat.
import { useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { Alert, Button } from "../design-system";
import { useAction } from "../../hooks/useAction";
import type { PolicySelection } from "../../hooks/usePolicySelection";
import { useResource } from "../../hooks/useResource";
import * as ai from "../../services/intelligenceService";
import ChatPanel from "./ChatPanel";
import LoadState from "./LoadState";
import { POLICY_TYPES } from "./labels";
import { formatDate, formatDateTime } from "../../utils/format";
import Icon from "../private/Icon";

export default function Conversations({
  selection,
  canRun,
  canRequestConsent = false,
  onNeedConsent,
  consentCancelCount = 0,
  benefitContext,
  floating = false,
}: {
  selection: PolicySelection;
  canRun: boolean;
  canRequestConsent?: boolean;
  onNeedConsent?: () => void;
  consentCancelCount?: number;
  benefitContext?: string;
  floating?: boolean;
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
  const onlyPolicy =
    selection.policies?.length === 1 ? selection.policies[0] : null;
  const needsPolicyChoice = Boolean(
    selection.policies &&
    selection.policies.length > 1 &&
    !selection.explicitPolicy,
  );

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
    const conversation = conversations?.find((item) => item.id === id);
    if (conversation) {
      selection.selectPolicy(conversation.policyId);
      selection.selectVersion(conversation.versionId);
    }
  };

  const versionLabel = (version: (typeof selection.versions)[number]) =>
    `${version.document.filename} · ${
      version.status === "active" ? "Confirmada" : version.status
    } · ${formatDate(version.document.createdAt)}`;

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
        {!floating && (
          <Button
            type="button"
            className="assistant-new"
            disabled={!conversations}
            onClick={() => open(null)}
          >
            Nueva conversación
          </Button>
        )}
        <h2 id="conversations-title">Mis conversaciones</h2>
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
          {floating && (
            <div className="floating-chat__conversation-actions">
              <button
                type="button"
                className="floating-chat__history-button"
                aria-expanded={drawer}
                aria-controls="assistant-side"
                onClick={() => setDrawer((value) => !value)}
              >
                <Icon name="copilot" />
                Mis conversaciones
              </button>
              <button
                type="button"
                className="floating-chat__new-button"
                disabled={!conversations}
                onClick={() => open(null)}
              >
                <span aria-hidden="true">+</span>
                Nueva conversación
              </button>
            </div>
          )}
          {!floating && (
            <button
              type="button"
              className="assistant-drawer-toggle"
              aria-expanded={drawer}
              aria-controls="assistant-side"
              onClick={() => setDrawer((value) => !value)}
            >
              Mis conversaciones
            </button>
          )}
          <h2 id="chat-title" className={floating ? "assistant-sr" : undefined}>
            {current ? policyName(current) : "Nueva conversación"}
          </h2>
          {floating && (selection.error || !selection.policies) && (
            <LoadState
              error={selection.error}
              label="Cargando sus pólizas"
              onRetry={selection.reload}
            />
          )}
          {floating && !selection.error && selection.policies?.length === 0 && (
            <p className="assistant-muted">
              Aún no tiene pólizas registradas.{" "}
              <Link to="/asegurado/polizas">Registre una póliza</Link> para
              consultarla.
            </p>
          )}
          {floating && (selection.policies?.length ?? 0) > 0 && (
            <div className="floating-chat__policy">
              <label htmlFor="floating-chat-policy">
                <Icon name="document" />
                <span>Póliza</span>
              </label>
              <select
                id="floating-chat-policy"
                value={
                  current?.policyId ??
                  (selection.explicitPolicy || selection.policies?.length === 1
                    ? selection.policyId
                    : "")
                }
                disabled={Boolean(current)}
                onChange={(event) => selection.selectPolicy(event.target.value)}
              >
                {(selection.policies?.length ?? 0) > 1 && !current && (
                  <option value="">Seleccione una póliza</option>
                )}
                {selection.policies?.map((policy) => {
                  const version = policy.currentVersion;
                  const label = version
                    ? `${version.document.filename} · ${
                        version.status === "active"
                          ? "Confirmada"
                          : version.status
                      } · ${formatDate(version.document.createdAt)}`
                    : `${POLICY_TYPES[policy.policyType]} · Sin documento disponible`;
                  return (
                    <option key={policy.id} value={policy.id}>
                      {label}
                    </option>
                  );
                })}
              </select>
              {!current &&
                selection.explicitPolicy &&
                selection.versions.length > 1 && (
                  <label
                    className="floating-chat__version"
                    htmlFor="floating-chat-version"
                  >
                    Documento
                    <select
                      id="floating-chat-version"
                      value={selection.versionId}
                      onChange={(event) =>
                        selection.selectVersion(event.target.value)
                      }
                    >
                      {selection.versions.map((version) => (
                        <option key={version.id} value={version.id}>
                          {versionLabel(version)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
            </div>
          )}
          {!floating && !current && selection.policies?.length === 0 && (
            <p className="assistant-muted">
              Aún no tiene pólizas registradas.{" "}
              <Link to="/asegurado/polizas">Registre una póliza</Link> para
              consultarla.
            </p>
          )}
          {!floating && !current && selection.error && (
            <LoadState
              error={selection.error}
              label="Cargando sus pólizas"
              onRetry={selection.reload}
            />
          )}
          {!floating && !current && needsPolicyChoice && (
            <label className="assistant-policy-choice">
              Póliza para esta consulta
              <select
                value=""
                onChange={(event) => selection.selectPolicy(event.target.value)}
              >
                <option value="">Elige una póliza</option>
                {selection.policies
                  ?.slice()
                  .sort(
                    (a, b) =>
                      Number(b.currentVersion?.status === "active") -
                      Number(a.currentVersion?.status === "active"),
                  )
                  .map((policy) => (
                    <option key={policy.id} value={policy.id}>
                      {policy.insurerName ?? "Aseguradora sin indicar"} ·{" "}
                      {policy.policyNumberMasked} ·{" "}
                      {policy.currentVersion?.document.filename ??
                        POLICY_TYPES[policy.policyType]}{" "}
                      ·{" "}
                      {policy.currentVersion?.document.createdAt
                        ? formatDate(policy.currentVersion.document.createdAt)
                        : "sin fecha de carga"}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {!floating && !current && onlyPolicy && (
            <p className="assistant-muted">
              Consultarás {POLICY_TYPES[onlyPolicy.policyType]}{" "}
              {onlyPolicy.policyNumberMasked}.
            </p>
          )}
          {!floating &&
            !current &&
            selection.explicitPolicy &&
            selection.versions.length > 1 && (
              <label className="assistant-policy-choice">
                Documento
                <select
                  value={versionId}
                  onChange={(event) =>
                    selection.selectVersion(event.target.value)
                  }
                >
                  {selection.versions.map((version) => (
                    <option key={version.id} value={version.id}>
                      {version.document.filename} ·{" "}
                      {version.status === "active"
                        ? "confirmada"
                        : `versión ${version.versionNumber}`}{" "}
                      · {formatDate(version.document.createdAt)}
                    </option>
                  ))}
                </select>
              </label>
            )}
        </header>
        <ChatPanel
          key={selected ?? "nueva"}
          conversationId={selected}
          canRun={canRun}
          canRequestConsent={canRequestConsent}
          onNeedConsent={onNeedConsent}
          consentCancelCount={consentCancelCount}
          canStart={Boolean(versionId) && !needsPolicyChoice}
          onStart={start}
          startError={selected ? null : action.error}
          initialMessage={initial?.id === selected ? initial?.text : undefined}
          initialPrompt={
            benefitContext
              ? `Quiero consultar sobre el beneficio seleccionado en Mis beneficios. Referencia: ${benefitContext}.`
              : undefined
          }
          floating={floating}
        />
      </section>
    </div>
  );
}
