// M05: página propia de un agente. SeguroChat usa su pantalla de conversación.
import { Link, Navigate, useParams } from "react-router-dom";
import AgentWorkspace from "../../components/agents/AgentWorkspace";
import {
  AGENTS_PATH,
  CHAT_PATH,
  findAgent,
} from "../../components/agents/catalog";

export default function AgentPage() {
  const agent = findAgent(useParams().agentId);
  if (!agent) return <Navigate to={AGENTS_PATH} replace />;
  if (agent.id === "seguro_chat") return <Navigate to={CHAT_PATH} replace />;
  return (
    <div className="insurance-page phase-page">
      <p className="private-portal__eyebrow">
        <Link to={AGENTS_PATH}>Catálogo de agentes</Link>
      </p>
      <AgentWorkspace key={agent.id} agent={agent} />
    </div>
  );
}
