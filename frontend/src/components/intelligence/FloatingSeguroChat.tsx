// Botón flotante de SeguroChat (ADR 0038, enmienda 1): solo la conversación, con el mismo
// consentimiento que la página. Nada se consulta hasta que la persona lo abre.
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { usePolicySelection } from "../../hooks/usePolicySelection";
import {
  CHAT_PATH,
  OPEN_FLOATING_CHAT_EVENT,
  findAgent,
} from "../agents/catalog";
import Icon from "../private/Icon";
import ChatConsentGate from "./ChatConsentGate";
import Conversations from "./Conversations";
import "../../styles/floating-segurochat.css";

const LABEL = "Abrir SeguroChat";
const chatAgent = findAgent("seguro_chat")!;

function ChatContent() {
  const selection = usePolicySelection();
  return (
    <ChatConsentGate>
      {({ granted, canRequest, requestConsent, cancelCount }) => (
        <Conversations
          selection={selection}
          floating
          canRun={granted}
          canRequestConsent={canRequest}
          onNeedConsent={requestConsent}
          consentCancelCount={cancelCount}
        />
      )}
    </ChatConsentGate>
  );
}

export default function FloatingSeguroChat({
  drawer,
  inert,
}: {
  /** Móvil o texto ampliado: la ventana no cabe y el botón lleva a la página. */
  drawer: boolean;
  /** El menú móvil está abierto: el botón queda fuera de alcance. */
  inert: boolean;
}) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  // «closed» conserva la conversación montada y oculta; «idle» no monta nada.
  const [view, setView] = useState<"idle" | "open" | "closed">("idle");
  const [lastPath, setLastPath] = useState(pathname);
  const focusPath = useRef(pathname);
  const closeRef = useRef<HTMLButtonElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  const previous = useRef(view);

  useEffect(() => {
    const openChat = () => {
      if (drawer) navigate(CHAT_PATH);
      else setView("open");
    };
    window.addEventListener(OPEN_FLOATING_CHAT_EVENT, openChat);
    return () => window.removeEventListener(OPEN_FLOATING_CHAT_EVENT, openChat);
  }, [drawer, navigate]);

  // Al cambiar de pantalla, o al pasar a modo móvil, la ventana se descarta.
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setView("idle");
  }
  if (drawer && view !== "idle") setView("idle");

  useEffect(() => {
    const routeChanged = focusPath.current !== pathname;
    focusPath.current = pathname;
    const before = previous.current;
    previous.current = view;
    if (before === view) return;
    if (view === "open") closeRef.current?.focus();
    else if (routeChanged || !openRef.current)
      document.getElementById("contenido")?.focus();
    else openRef.current.focus();
  }, [pathname, view]);

  if (pathname === CHAT_PATH) return null;

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== "Escape") return;
    // Ese Escape es del diálogo de consentimiento o del cajón de conversaciones.
    const inner = '[aria-modal="true"], .assistant-shell--open';
    if ((event.target as Element).closest(inner)) return;
    setView("closed");
  }

  return (
    <div className="floating-chat" inert={inert}>
      {drawer ? (
        <Link
          className="floating-chat__button"
          to={CHAT_PATH}
          aria-label={LABEL}
          title={LABEL}
        >
          <Icon name="copilot" />
        </Link>
      ) : (
        <>
          {view !== "idle" && (
            <section
              className="floating-chat__window"
              role="dialog"
              aria-labelledby="floating-chat-title"
              hidden={view === "closed"}
              onKeyDown={onKeyDown}
            >
              <header className="floating-chat__header">
                <span className="floating-chat__brand-icon" aria-hidden="true">
                  <Icon name="copilot" />
                </span>
                <div className="floating-chat__brand">
                  <h2 id="floating-chat-title">{chatAgent.title}</h2>
                  <small className="agent-technical-name">
                    Agente: {chatAgent.name}
                  </small>
                  <p>Tu asistente inteligente en seguros</p>
                </div>
                <div className="floating-chat__controls">
                  <button
                    type="button"
                    aria-label="Minimizar SeguroChat"
                    title="Minimizar SeguroChat"
                    onClick={() => setView("closed")}
                  >
                    <Icon name="minimize" />
                  </button>
                  <button
                    ref={closeRef}
                    type="button"
                    aria-label="Cerrar SeguroChat"
                    title="Cerrar SeguroChat"
                    onClick={() => setView("closed")}
                  >
                    <Icon name="close" />
                  </button>
                </div>
              </header>
              <p className="floating-chat__notice">
                <Icon name="info" />
                <span>
                  Se basa en sus documentos. La aseguradora decide coberturas y
                  pagos.
                </span>
              </p>
              <ChatContent />
            </section>
          )}
          {view !== "open" && (
            <div className="floating-chat__trigger">
              <span className="floating-chat__trigger-label">
                SeguroChat · ¿Necesita ayuda?
              </span>
              <button
                ref={openRef}
                type="button"
                className="floating-chat__button"
                aria-label={LABEL}
                aria-haspopup="dialog"
                title={LABEL}
                onClick={() => setView("open")}
              >
                <Icon name="copilot" />
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
