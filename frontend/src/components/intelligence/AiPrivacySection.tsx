// Inteligencia artificial en el Centro de Privacidad: autorización, historial de uso y
// controles de lo que SegurIA recuerda. Solo lee al abrir; borrar es una acción explícita.
import { useResource } from "../../hooks/useResource";
import * as ai from "../../services/intelligenceService";
import ConsentGate from "./ConsentGate";
import MemoryPanel from "./MemoryPanel";
import UsageHistory from "./UsageHistory";

export default function AiPrivacySection() {
  const history = useResource(
    ai.listInteractions,
    "No pudimos cargar el historial.",
  );
  const memory = useResource(
    ai.listMemories,
    "No pudimos cargar lo que SegurIA recuerda.",
  );
  const reload = () => {
    void history.reload();
    void memory.reload();
  };
  return (
    <section
      id="inteligencia-artificial"
      className="ai-page"
      aria-labelledby="ai-privacy-title"
    >
      <h2 id="ai-privacy-title">Inteligencia artificial</h2>
      <p>
        Controle si SegurIA puede usar inteligencia artificial con sus
        documentos, consulte cómo se respondieron sus consultas y borre lo que
        recuerda.
      </p>
      <ConsentGate onDecision={reload}>{() => null}</ConsentGate>
      <UsageHistory history={history} />
      <MemoryPanel memory={memory} />
    </section>
  );
}
