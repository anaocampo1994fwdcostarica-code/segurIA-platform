// Afirmaciones con su origen: cada punto muestra las citas de donde sale.
import type { Target } from "../../services/intelligenceService";
import type { Point } from "../../types/insights";
import Citations from "../intelligence/Citations";

export function TextSection({
  tone,
  title,
  items,
}: {
  tone: "missing" | "confirm";
  title: string;
  items: string[];
}) {
  if (items.length === 0) return null;
  return (
    <div className={`ai-section ai-section--${tone}`}>
      <h4>{title}</h4>
      <ul>
        {items.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

export default function PointsList({
  points,
  target,
  label,
}: {
  points: Point[];
  target?: Target;
  label: string;
}) {
  if (points.length === 0) return null;
  return (
    <ul aria-label={label}>
      {points.map((point, index) => (
        <li key={index}>
          <p>{point.statement}</p>
          <Citations citations={point.citations} target={target} />
        </li>
      ))}
    </ul>
  );
}
