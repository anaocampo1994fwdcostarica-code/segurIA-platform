import type {
  CitedStatement,
  Target,
} from "../../services/intelligenceService";
import Citations from "./Citations";

export default function CitedList({
  title,
  tone,
  points,
  target,
}: {
  title: string;
  tone: "found" | "general";
  points: CitedStatement[];
  target?: Target;
}) {
  if (points.length === 0) return null;
  return (
    <div className={`ai-section ai-section--${tone}`}>
      <h3>{title}</h3>
      <ul>
        {points.map((point, index) => (
          <li key={index}>
            <p>{point.statement}</p>
            <Citations citations={point.citations} target={target} />
          </li>
        ))}
      </ul>
    </div>
  );
}
