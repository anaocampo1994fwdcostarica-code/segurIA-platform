import { Alert } from "../design-system";
import type {
  DocumentCheckReply,
  Requirement,
  Target,
} from "../../services/intelligenceService";
import ActivityLog from "./ActivityLog";
import CitedList from "./CitedList";
import ModeNotice from "./ModeNotice";
import PageVerifier from "./PageVerifier";
import { formatDate } from "./labels";

function Requirements({
  title,
  tone,
  items,
  target,
}: {
  title: string;
  tone: "found" | "missing";
  items: Array<Requirement & { document?: { createdAt: string } }>;
  target?: Target;
}) {
  return (
    <div className={`ai-section ai-section--${tone}`}>
      <h3>{title}</h3>
      {items.length === 0 ? (
        <p>Ninguno.</p>
      ) : (
        <ul>
          {items.map((item) => (
            <li key={item.requirementClauseId}>
              <strong>{item.title}</strong>
              <blockquote>{item.quote}</blockquote>
              {item.document && (
                <p className="ds-note">
                  Documento asociado, cargado el{" "}
                  {formatDate(item.document.createdAt)}
                </p>
              )}
              {target ? (
                <PageVerifier
                  target={target}
                  pageNumber={item.pageNumber}
                  quote={item.quote}
                />
              ) : (
                <p className="ds-note">Página {item.pageNumber}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function DocumentCheckResult({
  reply,
  target,
}: {
  reply: DocumentCheckReply;
  target?: Target;
}) {
  return (
    <div className="ai-stack">
      <ModeNotice
        calculation
        mode={reply.mode}
        status={reply.status}
        notice={reply.notice}
      />
      {reply.status === "insufficient_info" && reply.notice && (
        <p role="note">{reply.notice}</p>
      )}
      {reply.status === "insufficient_info" && (
        <Alert tone="info">
          No hay información suficiente para revisar este trámite.
        </Alert>
      )}
      {reply.status === "blocked_by_validator" && (
        <Alert tone="warning">
          Las observaciones se descartaron porque no superaron la validación.
        </Alert>
      )}
      <Requirements
        title="Documentos asociados"
        tone="found"
        items={reply.provided}
        target={target}
      />
      <Requirements
        title="Faltantes"
        tone="missing"
        items={reply.missing}
        target={target}
      />
      <CitedList
        title="Observaciones"
        tone="general"
        points={reply.notes}
        target={target}
      />
      <ActivityLog
        activity={reply.activity}
        mode={reply.mode}
        status={reply.status}
        stopReason={reply.stopReason}
        citations={
          reply.notes.length > 0
            ? reply.notes.flatMap((note) => note.citations)
            : undefined
        }
      />
      <p className="ds-note">{reply.disclaimer}</p>
    </div>
  );
}
