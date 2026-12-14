// Pasos de un trámite, cada uno con su fuente cuando sale de la póliza.
import type { OrientationStep } from "../../types/insights";
import Source from "../preanalysis/Source";
import { keepAmounts } from "../../utils/format";

export default function PolicySteps({ steps }: { steps: OrientationStep[] }) {
  return (
    <ol className="pre-steps">
      {steps.map((step) => (
        <li key={step.order}>
          {keepAmounts(step.text)}
          <Source items={[step]} />
        </li>
      ))}
    </ol>
  );
}
