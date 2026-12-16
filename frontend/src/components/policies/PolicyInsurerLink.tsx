import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Alert, Button, Card } from "../design-system";
import { useAuth } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import { describeApiError } from "../../services/apiErrors";
import * as insurance from "../../services/insuranceService";
import { useResource } from "../../hooks/useResource";

interface Props {
  policy: Pick<
    insurance.PolicyDetail,
    | "id"
    | "policyType"
    | "insurerName"
    | "insurerOrganizationId"
    | "productName"
  >;
  /** Vuelve a cargar la póliza tras vincular o desvincular. */
  onChanged: () => unknown;
}

/**
 * Vínculo explícito con una aseguradora registrada: la póliza no se vincula sola ni por
 * coincidencia de nombre. Muestra qué se comparte y exige un consentimiento marcado.
 */
export default function PolicyInsurerLink({ policy, onChanged }: Props) {
  const { authorized } = useAuth();
  const linked = Boolean(policy.insurerOrganizationId);
  const [open, setOpen] = useState(false);
  const [productId, setProductId] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selectId = useId();
  const selectRef = useRef<HTMLSelectElement>(null);
  const openId = useId();
  const wasOpen = useRef(false);
  useEffect(() => {
    // El foco acompaña al formulario al abrirlo y vuelve al botón al cerrarlo.
    if (open) selectRef.current?.focus();
    else if (wasOpen.current) document.getElementById(openId)?.focus();
    wasOpen.current = open;
  }, [open, openId]);
  const consentId = useId();
  const loadProducts = useCallback(
    (token: string) => insurance.listInsuranceProducts(token),
    [],
  );
  const products = useResource(
    open && !linked ? loadProducts : null,
    "No pudimos cargar las aseguradoras disponibles.",
  );
  const options = (products.data?.products ?? []).filter(
    (item) => item.isActive && item.policyType === policy.policyType,
  );
  const chosen = options.find((item) => item.id === productId);

  async function run(
    work: (token: string) => Promise<unknown>,
    fallback: string,
  ) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await authorized(work, { safeToRepeat: false });
      setOpen(false);
      setProductId("");
      setConsent(false);
      await onChanged();
    } catch (cause) {
      if (!(cause instanceof StaleSessionError))
        setError(describeApiError(cause, fallback));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card aria-labelledby="policy-insurer-title">
      <h2 id="policy-insurer-title">Aseguradora vinculada</h2>
      {error && <Alert tone="error">{error}</Alert>}
      {linked ? (
        <>
          <p>
            Vinculada con{" "}
            <strong>{policy.insurerName ?? "su aseguradora"}</strong>
            {policy.productName ? ` · ${policy.productName}` : ""}.
          </p>
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={() =>
              void run(
                (token) => insurance.unlinkPolicyInsurer(policy.id, token),
                "No pudimos desvincular la póliza.",
              )
            }
          >
            Desvincular
          </Button>
        </>
      ) : !open ? (
        <>
          <p>
            Esta póliza no está vinculada con una aseguradora registrada en
            SegurIA. Es opcional y puede revocarlo cuando quiera.
          </p>
          <Button id={openId} type="button" onClick={() => setOpen(true)}>
            Vincular con mi aseguradora
          </Button>
        </>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!chosen || !consent) return;
            void run(
              (token) =>
                insurance.linkPolicyInsurer(
                  policy.id,
                  {
                    insurerOrganizationId: chosen.organizationId,
                    insuranceProductId: chosen.id,
                  },
                  token,
                ),
              "No pudimos vincular la póliza.",
            );
          }}
        >
          <div className="ds-field">
            <label htmlFor={selectId}>Aseguradora y producto</label>
            <select
              ref={selectRef}
              id={selectId}
              className="ds-input"
              value={productId}
              onChange={(event) => setProductId(event.target.value)}
              disabled={busy}
            >
              <option value="">Seleccione…</option>
              {options.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.organizationName} · {item.name}
                </option>
              ))}
            </select>
            {products.error && <Alert tone="error">{products.error}</Alert>}
            {!products.error && products.data && options.length === 0 && (
              <small className="ds-note">
                No hay aseguradoras disponibles para este tipo de seguro.
              </small>
            )}
          </div>
          <h3>Qué se comparte y qué no</h3>
          <ul>
            <li>
              La aseguradora <strong>no recibe</strong> su póliza, sus
              documentos, sus conversaciones, sus reembolsos ni sus datos
              médicos o financieros.
            </li>
            <li>
              Su póliza solo suma a un conteo agregado de asegurados de esa
              aseguradora, que se publica únicamente cuando el grupo llega a 5
              personas.
            </li>
            <li>
              A cambio, SegurIA le muestra la red de atención, las guías y los
              documentos de apoyo que esa aseguradora publica.
            </li>
            <li>Puede desvincular la póliza en cualquier momento.</li>
          </ul>
          <label htmlFor={consentId}>
            <input
              id={consentId}
              type="checkbox"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
              disabled={busy}
            />{" "}
            Entiendo lo anterior y autorizo vincular esta póliza con la
            aseguradora seleccionada.
          </label>
          <div>
            <Button type="submit" disabled={busy || !chosen || !consent}>
              Confirmar vínculo
            </Button>{" "}
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              Cancelar
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}
