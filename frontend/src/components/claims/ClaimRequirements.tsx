import { Alert } from "../design-system";
import * as claims from "../../services/claimsService";
import { useClaimMutation } from "./useClaimMutation";

/** Requisitos de la póliza para el trámite: marcar como reunidos y asociar documentos. */
export default function ClaimRequirements({
  claim,
  onChanged,
}: {
  claim: claims.ClaimTracking;
  onChanged: (claim: claims.ClaimTracking) => void;
}) {
  const mutation = useClaimMutation();
  async function apply(
    action: (token: string) => Promise<{ claim: claims.ClaimTracking }>,
    message: string,
  ) {
    const result = await mutation.run(action, message);
    if (result) onChanged(result.claim);
  }
  if (claim.requirements.length === 0)
    return (
      <p className="claims-muted">
        Esta póliza no tiene requisitos registrados para este trámite.
      </p>
    );
  const pending = claim.requirements.filter((item) => !item.fulfilled).length;
  return (
    <div className="claims-stack">
      {mutation.error && <Alert tone="error">{mutation.error}</Alert>}
      <p className="claims-muted">
        {pending === 0
          ? "Marcó todos los requisitos como reunidos."
          : `Le quedan ${pending} requisito${pending === 1 ? "" : "s"} por reunir.`}{" "}
        Usted decide qué considera reunido; SegurIA no lo verifica con su
        aseguradora.
      </p>
      <ul className="claims-requirements">
        {claim.requirements.map((requirement) => {
          const links = (claim.requirementEvidence ?? []).filter(
            (link) =>
              link.requirementId === requirement.id &&
              link.reviewStatus !== "retired",
          );
          return (
            <li key={requirement.id}>
              <label className="claims-check">
                <input
                  type="checkbox"
                  checked={requirement.fulfilled}
                  disabled={mutation.busy}
                  onChange={(event) =>
                    void apply(
                      claims.fulfillRequirement(
                        claim.id,
                        requirement.id,
                        event.target.checked,
                      ),
                      "No pudimos actualizar el requisito.",
                    )
                  }
                />
                <span>
                  <strong>{requirement.title}</strong>
                  <span
                    className={`claims-chip claims-chip--${requirement.fulfilled ? "success" : "warning"}`}
                  >
                    {requirement.fulfilled ? "Reunido" : "Pendiente"}
                  </span>
                </span>
              </label>
              {requirement.description && <p>{requirement.description}</p>}
              {claim.documents.length > 0 ? (
                <div className="claims-evidence">
                  <label htmlFor={`evidence-${requirement.id}`}>
                    Asociar documento del expediente
                  </label>
                  <select
                    id={`evidence-${requirement.id}`}
                    className="ds-input claims-select"
                    value=""
                    disabled={mutation.busy}
                    onChange={(event) => {
                      const documentId = event.target.value;
                      if (documentId)
                        void apply(
                          claims.linkRequirementDocument(
                            claim.id,
                            requirement.id,
                            documentId,
                          ),
                          "No pudimos asociar el documento al requisito.",
                        );
                    }}
                  >
                    <option value="">Seleccione un documento</option>
                    {claim.documents.map((document) => (
                      <option key={document.id} value={document.id}>
                        {document.filename}
                      </option>
                    ))}
                  </select>
                  {links.length > 0 && (
                    <ul>
                      {links.map((link) => (
                        <li key={link.id}>
                          {claim.documents.find(
                            (document) => document.id === link.documentId,
                          )?.filename ?? "Documento asociado"}
                          {" · Asociado, pendiente de revisión orientativa "}
                          <button
                            type="button"
                            className="claims-link-button"
                            disabled={mutation.busy}
                            onClick={() =>
                              void apply(
                                claims.linkRequirementDocument(
                                  claim.id,
                                  requirement.id,
                                  link.documentId,
                                  "retired",
                                ),
                                "No pudimos retirar el vínculo.",
                              )
                            }
                          >
                            Retirar vínculo
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : (
                <p className="claims-fine">
                  Vincule documentos al reembolso (pestaña Documentos) para
                  asociarlos a este requisito.
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
