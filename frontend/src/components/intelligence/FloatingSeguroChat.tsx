// Botón flotante de SeguroChat (ADR 0038, enmienda 1): solo la conversación, con el mismo
// consentimiento que la página. Nada se consulta hasta que la persona lo abre.
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { usePolicySelection } from "../../hooks/usePolicySelection";
import { CHAT_PATH } from "../agents/catalog";
import Icon from "../private/Icon";
import ChatConsentGate from "./ChatConsentGate";
import Conversations from "./Conversations";
import "../../styles/floating-segurochat.css";

const LABEL = "Abrir SeguroChat";

function ChatContent() {
  const selection = usePolicySelection();
  return (
    <ChatConsentGate>
      {({ granted, canRequest, requestConsent, cancelCount }) => (
        <Conversations
          selection={selection}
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
  // «closed» conserva la conversación montada y oculta; «idle» no monta nada.
  const [view, setView] = useState<"idle" | "open" | "closed">("idle");
  const [lastPath, setLastPath] = useState(pathname);
  const closeRef = useRef<HTMLButtonElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  const previous = useRef(view);

  // Al cambiar de pantalla, o al pasar a modo móvil, la ventana se descarta.
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setView("idle");
  }
  if (drawer && view !== "idle") setView("idle");

  useEffect(() => {
    const before = previous.current;
    previous.current = view;
    if (before === view) return;
    if (view === "open") closeRef.current?.focus();
    else if (view === "closed") openRef.current?.focus();
    // La ventana se desmontó con el foco dentro: pasa al contenido.
    else if (before === "open" && document.activeElement === document.body)
      document.getElementById("contenido")?.focus();
  }, [view]);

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
                <h2 id="floating-chat-title">SeguroChat</h2>
                <button
                  ref={closeRef}
                  type="button"
                  aria-label="Cerrar SeguroChat"
                  onClick={() => setView("closed")}
                >
                  <Icon name="close" />
                </button>
              </header>
              <p className="floating-chat__notice">
                Se basa en sus documentos. La aseguradora decide coberturas y
                pagos.
              </p>
              <ChatContent />
            </section>
          )}
          {view !== "open" && (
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
          )}
        </>
      )}
    </div>
  );
}
