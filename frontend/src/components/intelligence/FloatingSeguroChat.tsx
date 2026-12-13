import { useState } from "react";
import { Link } from "react-router-dom";
import ConsentGate from "./ConsentGate";
import Conversations from "./Conversations";
import { usePolicySelection } from "../../hooks/usePolicySelection";
import "../../styles/floating-segurochat.css";

function ChatContent() {
  const selection = usePolicySelection();
  return (
    <div className="floating-chat__body">
      <ConsentGate>
        {(granted) => <Conversations selection={selection} canRun={granted} />}
      </ConsentGate>
    </div>
  );
}

export default function FloatingSeguroChat() {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const show = () => {
    setMounted(true);
    setOpen(true);
  };
  return (
    <div className="floating-chat">
      {mounted && (
        <section
          className="floating-chat__window"
          role="dialog"
          aria-label="SeguroChat · Tu guía inteligente en seguros"
          hidden={!open}
        >
          <header className="floating-chat__header">
            <strong>SeguroChat · Tu guía inteligente en seguros</strong>
            <div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Minimizar SeguroChat"
              >
                −
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Cerrar SeguroChat"
              >
                ×
              </button>
            </div>
          </header>
          <div className="floating-chat__content">
            <ChatContent />
          </div>
          <nav
            className="floating-chat__links"
            aria-label="Módulos relacionados"
          >
            <Link to="/asegurado/polizas">Analizar mi póliza</Link>
            <Link to="/asegurado/estimar-costos">Estimar costos</Link>
            <Link to="/asegurado/documentos">Mis documentos</Link>
            <Link to="/asegurado/reembolsos">Mis reembolsos</Link>
            <Link to="/asegurado/finanzas">Mis finanzas</Link>
          </nav>
          <p className="floating-chat__notice">
            Las respuestas se basan en tus documentos y fuentes disponibles. La
            aseguradora determina las coberturas y los pagos.
          </p>
        </section>
      )}
      {!open && (
        <button
          type="button"
          className="floating-chat__button"
          title="SeguroChat — Tu guía inteligente en seguros"
          aria-label="Abrir SeguroChat — Tu guía inteligente en seguros"
          onClick={show}
        >
          ✦
        </button>
      )}
    </div>
  );
}
