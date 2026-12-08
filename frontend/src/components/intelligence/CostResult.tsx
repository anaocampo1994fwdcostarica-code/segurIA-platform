import { Alert } from "../design-system";
import type { CostReply, Target } from "../../services/intelligenceService";
import ActivityLog from "./ActivityLog";
import Citations from "./Citations";
import CostBreakdown from "./CostBreakdown";
import ModeNotice from "./ModeNotice";

export default function CostResult({
  reply,
  target,
}: {
  reply: CostReply;
  target: Target;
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
      <h3>Estimación</h3>
      <CostBreakdown calculation={reply.calculation} />
      {reply.status === "blocked_by_validator" && (
        <Alert tone="warning">
          La explicación se descartó porque no superó la validación.
        </Alert>
      )}
      {reply.explanation.map((text, index) => (
        <p key={index}>{text}</p>
      ))}
      <Citations citations={reply.citations} target={target} />
      <ActivityLog
        activity={reply.activity}
        mode={reply.mode}
        status={reply.status}
        stopReason={reply.stopReason}
        citations={reply.citations}
      />
      <p className="ds-note">{reply.disclaimer}</p>
    </div>
  );
}
