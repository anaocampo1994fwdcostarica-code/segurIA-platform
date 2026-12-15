// Orientación determinista de un trámite: requisitos, pasos y plazos leídos sin modelo de IA.
import type { ClaimOrientation } from "../../types/insights";
import Source from "../preanalysis/Source";
import PolicySteps from "./PolicySteps";
import RequirementList from "./RequirementList";
import { keepAmounts } from "../../utils/format";

export default function ClaimOrientationView({
  orientation,
}: {
  orientation: ClaimOrientation;
}) {
  return (
    <section className="ai-stack" aria-label="Requisitos y pasos del trámite">
      <h3>Requisitos y pasos del trámite</h3>
      <RequirementList
        requirements={orientation.requirements}
        missingCount={orientation.missingCount}
        note={orientation.note}
      />
      <h4>Pasos a seguir</h4>
      <p className="ds-note">{orientation.stepsLabel}</p>
      <PolicySteps steps={orientation.steps} />
      {orientation.deadlines.length > 0 && (
        <>
          <h4>Plazos</h4>
          <ul>
            {orientation.deadlines.map((item, index) => (
              <li key={index}>
                <strong>{item.label}:</strong> {keepAmounts(item.text)}
                <Source items={[item]} />
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="ds-note">{orientation.disclaimer}</p>
    </section>
  );
}
