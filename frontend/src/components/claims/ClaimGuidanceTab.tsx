import { useCallback, useState } from "react";
import { Button } from "../design-system";
import * as claims from "../../services/claimsService";
import { useResource } from "../../hooks/useResource";
import ClaimInsights from "../insights/ClaimInsights";
import LoadState from "../intelligence/LoadState";
import type { Target } from "../../services/intelligenceService";
import ClaimContacts from "./ClaimContacts";

/** Contactos (bajo demanda) y orientación con IA solo cuando la persona la pide. */
export default function ClaimGuidanceTab({
  claim,
  target,
}: {
  claim: claims.ClaimTracking;
  target?: Target;
}) {
  const [asked, setAsked] = useState(false);
  const load = useCallback(
    (token: string) => claims.getClaimEmailDraft(token, claim.id),
    [claim.id],
  );
  const contacts = useResource(load, "No pudimos cargar los contactos.");
  return (
    <div className="claims-stack">
      <section aria-labelledby={`contacts-${claim.id}`}>
        <h3 id={`contacts-${claim.id}`}>Contactos de su aseguradora</h3>
        {contacts.data ? (
          contacts.data.draft.contacts.length ? (
            <ClaimContacts contacts={contacts.data.draft.contacts} />
          ) : (
            <p className="claims-muted">
              Su aseguradora aún no tiene contactos registrados en SegurIA.
            </p>
          )
        ) : (
          <LoadState
            error={contacts.error}
            label="Cargando contactos"
            onRetry={() => void contacts.reload()}
          />
        )}
      </section>
      <section aria-labelledby={`guide-${claim.id}`}>
        <h3 id={`guide-${claim.id}`}>Orientación del trámite</h3>
        {asked ? (
          <ClaimInsights claimId={claim.id} target={target} />
        ) : (
          <>
            <p className="claims-muted">
              Una revisión orientativa de qué le falta entregar y cuáles son los
              próximos pasos. Solo se genera cuando usted la pide.
            </p>
            <Button type="button" onClick={() => setAsked(true)}>
              Obtener orientación del trámite
            </Button>
          </>
        )}
      </section>
    </div>
  );
}
